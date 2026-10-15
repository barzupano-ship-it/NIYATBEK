import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, SaleKind } from '@prisma/client';
import { decimal, money } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSaleDto } from './dto/create-sale.dto';

const saleInclude = {
  employee: true,
  bracelet: true,
  session: { include: { activatedBy: true } },
  extension: { include: { session: { include: { activatedBy: true } } } },
} satisfies Prisma.SaleInclude;

export type SaleRecord = Prisma.SaleGetPayload<{ include: typeof saleInclude }>;

@Injectable()
export class SalesService {
  constructor(private readonly prisma: PrismaService) {}

  present(sale: SaleRecord) {
    const visit = sale.session ?? sale.extension?.session ?? null;
    return {
      id: sale.id,
      kind: sale.kind,
      amount: money(sale.amount) as string,
      paymentMethod: sale.paymentMethod,
      description: sale.description,
      employeeId: sale.employeeId,
      employeeName: sale.employee?.name ?? null,
      employeeEmail: sale.employee?.email ?? null,
      braceletId: sale.braceletId,
      braceletNumber: sale.bracelet?.number ?? null,
      braceletUid: sale.bracelet?.uid ?? null,
      sessionId: visit?.id ?? null,
      extensionId: sale.extension?.id ?? null,
      extensionMinutes: sale.extension?.addedMinutes ?? null,
      createdAt: sale.createdAt.toISOString(),
      session: visit
        ? {
            id: visit.id,
            status: visit.status,
            plannedDurationMinutes: visit.plannedDurationMinutes,
            startedAt: visit.startedAt.toISOString(),
            endsAt: visit.endsAt.toISOString(),
            endedAt: visit.endedAt?.toISOString() ?? null,
            returnedAt: visit.returnedAt?.toISOString() ?? null,
            activatedByName: visit.activatedBy?.name ?? null,
          }
        : null,
    };
  }

  async createTicket(dto: CreateSaleDto, employeeId: string) {
    if (dto.braceletId) {
      const bracelet = await this.prisma.bracelet.findUnique({ where: { id: dto.braceletId } });
      if (!bracelet) throw new NotFoundException('Браслет не найден');
    }
    const created = await this.prisma.sale.create({
      data: {
        kind: SaleKind.TICKET,
        amount: decimal(dto.amount),
        paymentMethod: dto.paymentMethod,
        description: dto.description?.trim() || 'Продажа билета',
        employeeId,
        braceletId: dto.braceletId ?? null,
      },
      include: saleInclude,
    });
    return this.present(created);
  }

  async list(unlinked?: boolean, braceletId?: string) {
    const where: Prisma.SaleWhereInput = {};
    if (unlinked) {
      where.session = { is: null };
      where.extension = { is: null };
      where.kind = SaleKind.TICKET;
      if (braceletId) {
        where.OR = [{ braceletId }, { braceletId: null }];
      }
    }
    const items = await this.prisma.sale.findMany({
      where,
      include: saleInclude,
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    return { items: items.map((item) => this.present(item)) };
  }

  async accounting() {
    const items = await this.prisma.sale.findMany({
      include: saleInclude,
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    const total = items.reduce((sum, item) => sum.add(item.amount), new Prisma.Decimal(0));
    return {
      count: items.length,
      totalAmount: money(total) as string,
      items: items.map((item) => this.present(item)),
    };
  }

  async linkTicket(tx: Prisma.TransactionClient, saleId: string, braceletId: string) {
    const sale = await tx.sale.findUnique({
      where: { id: saleId },
      include: { session: true, extension: true },
    });
    if (!sale) throw new NotFoundException('Продажа не найдена');
    if (sale.kind !== SaleKind.TICKET) {
      throw new BadRequestException('К сессии можно привязать только продажу билета');
    }
    if (sale.session || sale.extension) {
      throw new BadRequestException('Продажа уже связана с другой операцией');
    }
    if (sale.braceletId && sale.braceletId !== braceletId) {
      throw new BadRequestException('Продажа относится к другому браслету');
    }
    if (!sale.braceletId) {
      await tx.sale.update({ where: { id: sale.id }, data: { braceletId } });
    }
    return sale;
  }
}
