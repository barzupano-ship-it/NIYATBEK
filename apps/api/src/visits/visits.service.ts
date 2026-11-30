import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PaymentMethod, Prisma, SaleKind, VisitStatus } from '@prisma/client';
import { MIN_DURATION_MINUTES, minutesToMs, toNumber } from '../common/duration';
import { decimalDuration } from '../common/money';
import { isUniqueViolation } from '../common/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { CloseVisitDto } from './dto/close-visit.dto';
import { ExtendVisitDto } from './dto/extend-visit.dto';
import { SellTicketDto } from './dto/sell-ticket.dto';
import { presentVisit, visitIncludeArgs } from './visit.presenter';

@Injectable()
export class VisitsService {
  constructor(private readonly prisma: PrismaService) {}

  @Interval(15000)
  async expireDueVisits() {
    await this.reconcileExpired();
  }

  async reconcileExpired(tx: Prisma.TransactionClient | PrismaService = this.prisma) {
    const now = new Date();
    const due = await tx.visit.findMany({
      where: { status: VisitStatus.ACTIVE, endsAt: { lte: now } },
      select: { id: true, endsAt: true },
    });
    for (const visit of due) {
      await tx.visit.update({
        where: { id: visit.id },
        data: { status: VisitStatus.EXPIRED, endedAt: visit.endsAt },
      });
    }
  }

  async listActive(search?: string, status?: VisitStatus) {
    await this.reconcileExpired();
    const now = new Date();
    const items = await this.prisma.visit.findMany({
      where: {
        status: status ?? { in: [VisitStatus.ACTIVE, VisitStatus.EXPIRED] },
        ...(search
          ? {
              OR: [
                { number: { contains: search.trim(), mode: 'insensitive' } },
                { guestName: { contains: search.trim(), mode: 'insensitive' } },
                { cardUid: { contains: search.trim().toUpperCase(), mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: visitIncludeArgs,
      orderBy: { endsAt: 'asc' },
    });
    return {
      serverNow: now.toISOString(),
      items: items.map((item) => presentVisit(item, now)),
    };
  }

  async sell(dto: SellTicketDto, userId: string) {
    const tariff = await this.prisma.tariff.findUnique({ where: { id: dto.tariffId } });
    if (!tariff || !tariff.active) throw new NotFoundException('Тариф не найден');

    let durationMinutes = toNumber(tariff.durationMinutes);
    let price = tariff.price;
    if (tariff.isCustom) {
      if (!dto.customDurationMinutes) throw new BadRequestException('Укажите продолжительность');
      if (dto.customPrice == null) throw new BadRequestException('Укажите цену');
      durationMinutes = dto.customDurationMinutes;
      price = new Prisma.Decimal(dto.customPrice);
    }
    if (!Number.isFinite(durationMinutes) || durationMinutes < MIN_DURATION_MINUTES) {
      throw new BadRequestException('Некорректная продолжительность');
    }

    const now = new Date();
    const endsAt = new Date(now.getTime() + minutesToMs(durationMinutes));
    const guestName = dto.guestName.trim();
    if (!guestName) throw new BadRequestException('Введите имя клиента');
    const cardUid = normalizeCardUid(dto.cardUid);

    if (cardUid) {
      const activeWithCard = await this.prisma.visit.findFirst({
        where: { cardUid, status: VisitStatus.ACTIVE },
      });
      if (activeWithCard) {
        throw new ConflictException(`Карта уже привязана к активному билету ${activeWithCard.number}`);
      }
    }

    try {
      const visit = await this.prisma.$transaction(async (tx) => {
        await this.reconcileExpired(tx);

        if (cardUid) {
          // Auto-close expired tickets on this card so it can be sold again.
          await tx.visit.updateMany({
            where: { cardUid, status: VisitStatus.EXPIRED },
            data: {
              status: VisitStatus.COMPLETED,
              endedAt: now,
              closedById: userId,
            },
          });

          const stillActive = await tx.visit.findFirst({
            where: { cardUid, status: VisitStatus.ACTIVE },
          });
          if (stillActive) {
            throw new ConflictException(`Карта уже привязана к активному билету ${stillActive.number}`);
          }
        }

        const number = await this.nextTicketNumber(tx);
        const sale = await tx.sale.create({
          data: {
            kind: SaleKind.TICKET,
            amount: price,
            paymentMethod: dto.paymentMethod,
            description: cardUid
              ? `Билет ${number} · ${tariff.name} · карта ${cardUid}`
              : `Билет ${number} · ${tariff.name}`,
            employeeId: userId,
          },
        });
        return tx.visit.create({
          data: {
            number,
            guestName,
            cardUid,
            status: VisitStatus.ACTIVE,
            plannedDurationMinutes: decimalDuration(durationMinutes),
            startedAt: now,
            endsAt,
            tariffId: tariff.id,
            openedById: userId,
            saleId: sale.id,
          },
          include: visitIncludeArgs,
        });
      });

      return { serverNow: now.toISOString(), visit: presentVisit(visit, now) };
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      if (isUniqueViolation(error)) {
        throw new ConflictException('Не удалось создать билет, попробуйте ещё раз');
      }
      throw error;
    }
  }

  async extend(visitId: string, dto: ExtendVisitDto, userId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.reconcileExpired(tx);
        const visit = await tx.visit.findUnique({
          where: { id: visitId },
          include: visitIncludeArgs,
        });
        if (!visit) throw new NotFoundException('Визит не найден');
        if (visit.status === VisitStatus.COMPLETED) {
          throw new ConflictException('Визит уже закрыт');
        }

        const existing = await tx.visitExtension.findUnique({
          where: { idempotencyKey: dto.idempotencyKey },
          include: { visit: { include: visitIncludeArgs } },
        });
        if (existing) {
          return {
            replayed: true,
            serverNow: new Date().toISOString(),
            visit: presentVisit(existing.visit, new Date()),
          };
        }

        const charge = dto.amount != null;
        if (charge && !dto.paymentMethod) {
          throw new BadRequestException('Укажите способ оплаты');
        }

        if (!Number.isFinite(dto.additionalMinutes) || dto.additionalMinutes < MIN_DURATION_MINUTES) {
          throw new BadRequestException('Некорректная продолжительность');
        }

        const previousEndsAt = visit.endsAt;
        const base = previousEndsAt.getTime() > Date.now() ? previousEndsAt : new Date();
        const newEndsAt = new Date(base.getTime() + minutesToMs(dto.additionalMinutes));

        let saleId: string | undefined;
        if (charge) {
          const sale = await tx.sale.create({
            data: {
              kind: SaleKind.EXTENSION,
              amount: new Prisma.Decimal(dto.amount!),
              paymentMethod: dto.paymentMethod as PaymentMethod,
              description: `Продление ${visit.number} · +${dto.additionalMinutes} мин`,
              employeeId: userId,
            },
          });
          saleId = sale.id;
        }

        await tx.visitExtension.create({
          data: {
            visitId: visit.id,
            addedMinutes: decimalDuration(dto.additionalMinutes),
            idempotencyKey: dto.idempotencyKey,
            createdById: userId,
            previousEndsAt,
            newEndsAt,
            saleId,
          },
        });

        const updated = await tx.visit.update({
          where: { id: visit.id },
          data: {
            endsAt: newEndsAt,
            status: VisitStatus.ACTIVE,
            endedAt: null,
          },
          include: visitIncludeArgs,
        });

        return {
          replayed: false,
          serverNow: new Date().toISOString(),
          visit: presentVisit(updated, new Date()),
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        const existing = await this.prisma.visitExtension.findUnique({
          where: { idempotencyKey: dto.idempotencyKey },
          include: { visit: { include: visitIncludeArgs } },
        });
        if (existing) {
          return {
            replayed: true,
            serverNow: new Date().toISOString(),
            visit: presentVisit(existing.visit, new Date()),
          };
        }
      }
      throw error;
    }
  }

  async close(visitId: string, userId: string, dto: CloseVisitDto = {}) {
    await this.reconcileExpired();
    const visit = await this.prisma.visit.findUnique({
      where: { id: visitId },
      include: visitIncludeArgs,
    });
    if (!visit) throw new NotFoundException('Визит не найден');
    if (visit.status === VisitStatus.COMPLETED) {
      throw new ConflictException('Визит уже закрыт');
    }

    const lostCard = Boolean(dto.lostCard);
    if (visit.cardUid && !lostCard) {
      const scanned = normalizeCardUid(dto.cardUid);
      if (!scanned) {
        throw new BadRequestException('Приложите карту для закрытия заказа');
      }
      if (scanned !== visit.cardUid) {
        throw new ConflictException('Карта не совпадает с этим заказом');
      }
    }

    const now = new Date();
    const presented = presentVisit(visit, now);
    const updated = await this.prisma.visit.update({
      where: { id: visitId },
      data: {
        status: VisitStatus.COMPLETED,
        endedAt: now,
        closedById: userId,
      },
      include: visitIncludeArgs,
    });
    return {
      serverNow: now.toISOString(),
      lostCard,
      receipt: buildCloseReceipt(presented, lostCard),
      visit: presentVisit(updated, now),
    };
  }

  private async nextTicketNumber(tx: Prisma.TransactionClient) {
    const last = await tx.visit.findFirst({
      where: { number: { startsWith: 'TK-' } },
      orderBy: { number: 'desc' },
      select: { number: true },
    });
    const next = last ? Number(last.number.replace(/^TK-/, '')) + 1 : 1;
    if (!Number.isFinite(next) || next < 1) {
      return `TK-${Date.now().toString().slice(-6)}`;
    }
    return `TK-${String(next).padStart(4, '0')}`;
  }
}

function buildCloseReceipt(
  visit: ReturnType<typeof presentVisit>,
  lostCard: boolean,
) {
  const ticketAmount = Number(visit.sale?.amount ?? 0);
  const extensionsAmount = visit.extensions.reduce(
    (sum, item) => sum + Number(item.sale?.amount ?? 0),
    0,
  );
  const debtAmount = Number(visit.debtAmount ?? 0);
  const totalAmount = ticketAmount + extensionsAmount + debtAmount;
  return {
    number: visit.number,
    guestName: visit.guestName,
    cardUid: visit.cardUid,
    lostCard,
    ticketAmount: ticketAmount.toFixed(2),
    extensionsAmount: extensionsAmount.toFixed(2),
    debtAmount: debtAmount.toFixed(2),
    overdueMinutes: Math.ceil(Math.max(0, visit.overdueSeconds) / 60),
    totalAmount: totalAmount.toFixed(2),
    startedAt: visit.startedAt,
    endsAt: visit.endsAt,
    closedAt: new Date().toISOString(),
    lines: [
      ...(visit.sale
        ? [{ label: `Билет · ${visit.tariff?.name ?? 'Тариф'}`, amount: visit.sale.amount }]
        : []),
      ...visit.extensions
        .filter((item) => item.sale)
        .map((item) => ({
          label: `Продление · +${item.addedMinutes} мин`,
          amount: item.sale!.amount,
        })),
      ...(debtAmount > 0
        ? [{ label: `Задолженность · ${Math.ceil(visit.overdueSeconds / 60)} мин`, amount: debtAmount.toFixed(2) }]
        : []),
    ],
  };
}

function normalizeCardUid(value?: string | null): string | null {
  if (!value) return null;
  const uid = value.trim().toUpperCase().replace(/[\s_]/g, '');
  if (!uid) return null;
  if (!/^[A-Z0-9:-]{4,64}$/.test(uid)) {
    throw new BadRequestException('Некорректный номер карты');
  }
  return uid;
}
