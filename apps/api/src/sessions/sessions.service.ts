import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { BraceletStatus, PaymentMethod, Prisma, SessionStatus } from '@prisma/client';
import { isUniqueViolation } from '../common/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { SalesService } from '../sales/sales.service';
import { presentSession, sessionIncludeArgs } from './session.presenter';

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sales: SalesService,
  ) {}

  @Interval(15000)
  async expireDueSessions() {
    await this.reconcileExpired();
  }

  async reconcileExpired(tx: Prisma.TransactionClient | PrismaService = this.prisma) {
    const now = new Date();
    const due = await tx.session.findMany({
      where: { status: SessionStatus.ACTIVE, returnedAt: null, endsAt: { lte: now } },
      select: { id: true, braceletId: true, endsAt: true },
    });
    for (const session of due) {
      await tx.session.updateMany({
        where: { id: session.id, status: SessionStatus.ACTIVE },
        data: { status: SessionStatus.EXPIRED, endedAt: session.endsAt },
      });
      await tx.bracelet.updateMany({
        where: { id: session.braceletId, status: BraceletStatus.ACTIVE },
        data: { status: BraceletStatus.EXPIRED },
      });
    }
  }

  async listOpen(search?: string, status?: BraceletStatus) {
    await this.reconcileExpired();
    const now = new Date();
    const items = await this.prisma.session.findMany({
      where: {
        returnedAt: null,
        bracelet: {
          status: status ?? { in: [BraceletStatus.ACTIVE, BraceletStatus.EXPIRED] },
          ...(search
            ? {
                OR: [
                  { number: { contains: search.trim(), mode: 'insensitive' } },
                  { uid: { contains: search.trim(), mode: 'insensitive' } },
                ],
              }
            : {}),
        },
      },
      include: sessionIncludeArgs,
      orderBy: { endsAt: 'asc' },
    });
    return {
      serverNow: now.toISOString(),
      items: items.map((item) => presentSession(item, now)),
    };
  }

  async activate(braceletId: string, userId: string, saleId?: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const bracelet = await this.lockBracelet(tx, braceletId);
        await this.expireBraceletIfDue(tx, braceletId);
        const current = await tx.bracelet.findUniqueOrThrow({ where: { id: braceletId } });
        if (current.status === BraceletStatus.BLOCKED) {
          throw new ConflictException('Браслет заблокирован');
        }
        if (current.status !== BraceletStatus.READY) {
          throw new ConflictException('Браслет нельзя активировать: нет статуса «готов» или уже есть сессия');
        }
        const open = await tx.session.findFirst({ where: { braceletId, returnedAt: null } });
        if (open) {
          throw new ConflictException('У браслета уже есть незавершённая сессия');
        }
        let linkedSaleId: string | undefined;
        if (saleId) {
          const sale = await this.sales.linkTicket(tx, saleId, braceletId);
          linkedSaleId = sale.id;
        }
        const startedAt = new Date();
        const endsAt = new Date(startedAt.getTime() + current.assignedDurationMinutes * 60_000);
        const session = await tx.session.create({
          data: {
            braceletId,
            status: SessionStatus.ACTIVE,
            plannedDurationMinutes: current.assignedDurationMinutes,
            startedAt,
            endsAt,
            activatedById: userId,
            saleId: linkedSaleId,
          },
        });
        await tx.bracelet.update({
          where: { id: braceletId },
          data: { status: BraceletStatus.ACTIVE },
        });
        void bracelet;
        const full = await tx.session.findUniqueOrThrow({ where: { id: session.id }, include: sessionIncludeArgs });
        const now = new Date();
        return { serverNow: now.toISOString(), session: presentSession(full, now) };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('У браслета уже есть незавершённая сессия');
      }
      throw error;
    }
  }

  async extend(
    braceletId: string,
    userId: string,
    input: { additionalMinutes: number; idempotencyKey: string; amount?: number; paymentMethod?: PaymentMethod },
  ) {
    if ((input.amount == null) !== (input.paymentMethod == null)) {
      throw new BadRequestException('Для оплачиваемого продления укажите сумму и способ оплаты');
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockBracelet(tx, braceletId);
        await this.expireBraceletIfDue(tx, braceletId);
        const bracelet = await tx.bracelet.findUniqueOrThrow({ where: { id: braceletId } });
        const open = await tx.session.findFirst({ where: { braceletId, returnedAt: null } });
        if (!open || bracelet.status !== BraceletStatus.ACTIVE || open.status !== SessionStatus.ACTIVE) {
          throw new ConflictException('Продлить можно только браслет с активной сессией');
        }
        if (open.endsAt.getTime() <= Date.now()) {
          throw new ConflictException('Время сессии уже закончилось');
        }
        const existing = await tx.sessionExtension.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          include: { session: true },
        });
        if (existing) {
          if (existing.sessionId !== open.id) {
            throw new ConflictException('Этот запрос продления уже обработан');
          }
          const full = await tx.session.findUniqueOrThrow({ where: { id: open.id }, include: sessionIncludeArgs });
          const now = new Date();
          return { serverNow: now.toISOString(), session: presentSession(full, now), replayed: true };
        }
        const previousEndsAt = open.endsAt;
        const newEndsAt = new Date(previousEndsAt.getTime() + input.additionalMinutes * 60_000);
        await tx.session.update({ where: { id: open.id }, data: { endsAt: newEndsAt } });
        const extensionSale =
          input.amount != null && input.paymentMethod
            ? await tx.sale.create({
                data: {
                  kind: 'EXTENSION',
                  amount: new Prisma.Decimal(input.amount).toDecimalPlaces(2),
                  paymentMethod: input.paymentMethod,
                  description: `Продление ${bracelet.number} на ${input.additionalMinutes} мин`,
                  employeeId: userId,
                  braceletId,
                },
              })
            : null;
        await tx.sessionExtension.create({
          data: {
            sessionId: open.id,
            addedMinutes: input.additionalMinutes,
            idempotencyKey: input.idempotencyKey,
            createdById: userId,
            previousEndsAt,
            newEndsAt,
            saleId: extensionSale?.id,
          },
        });
        const full = await tx.session.findUniqueOrThrow({ where: { id: open.id }, include: sessionIncludeArgs });
        const now = new Date();
        return { serverNow: now.toISOString(), session: presentSession(full, now), replayed: false };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        const existing = await this.prisma.sessionExtension.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
        });
        if (existing) {
          const full = await this.prisma.session.findUniqueOrThrow({
            where: { id: existing.sessionId },
            include: sessionIncludeArgs,
          });
          const now = new Date();
          return { serverNow: now.toISOString(), session: presentSession(full, now), replayed: true };
        }
        throw new ConflictException('Не удалось продлить сессию');
      }
      throw error;
    }
  }

  async returnToReady(braceletId: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockBracelet(tx, braceletId);
      await this.expireBraceletIfDue(tx, braceletId);
      const bracelet = await tx.bracelet.findUniqueOrThrow({ where: { id: braceletId } });
      const open = await tx.session.findFirst({ where: { braceletId, returnedAt: null } });
      if (!open) throw new ConflictException('Нет сессии, которую можно завершить');
      const now = new Date();
      if (open.status === SessionStatus.ACTIVE) {
        await tx.session.update({
          where: { id: open.id },
          data: {
            status: SessionStatus.COMPLETED,
            endedAt: now,
            returnedAt: now,
            returnedById: userId,
          },
        });
      } else {
        await tx.session.update({
          where: { id: open.id },
          data: {
            endedAt: open.endedAt ?? open.endsAt,
            returnedAt: now,
            returnedById: userId,
          },
        });
      }
      const nextStatus = bracelet.status === BraceletStatus.BLOCKED ? BraceletStatus.BLOCKED : BraceletStatus.READY;
      await tx.bracelet.update({ where: { id: braceletId }, data: { status: nextStatus } });
      const full = await tx.session.findUniqueOrThrow({ where: { id: open.id }, include: sessionIncludeArgs });
      return { serverNow: now.toISOString(), session: presentSession(full, now) };
    });
  }

  private async expireBraceletIfDue(tx: Prisma.TransactionClient, braceletId: string) {
    const now = new Date();
    const open = await tx.session.findFirst({ where: { braceletId, returnedAt: null } });
    if (open && open.status === SessionStatus.ACTIVE && open.endsAt <= now) {
      await tx.session.update({
        where: { id: open.id },
        data: { status: SessionStatus.EXPIRED, endedAt: open.endsAt },
      });
      await tx.bracelet.updateMany({
        where: { id: braceletId, status: BraceletStatus.ACTIVE },
        data: { status: BraceletStatus.EXPIRED },
      });
    }
  }

  private async lockBracelet(tx: Prisma.TransactionClient, braceletId: string) {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "Bracelet" WHERE "id" = ${braceletId} FOR UPDATE
    `;
    if (rows.length === 0) throw new NotFoundException('Браслет не найден');
    return rows[0];
  }
}
