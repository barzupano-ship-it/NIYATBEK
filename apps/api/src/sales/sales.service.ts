import { Injectable } from '@nestjs/common';
import { Prisma, SaleKind } from '@prisma/client';
import { money } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';

const saleInclude = {
  employee: true,
  visit: { include: { openedBy: true } },
  extension: { include: { visit: { include: { openedBy: true } } } },
} satisfies Prisma.SaleInclude;

export type SaleRecord = Prisma.SaleGetPayload<{ include: typeof saleInclude }>;

@Injectable()
export class SalesService {
  constructor(private readonly prisma: PrismaService) {}

  present(sale: SaleRecord, cardUseCounts: Map<string, number> = new Map()) {
    const visit = sale.visit ?? sale.extension?.visit ?? null;
    const cardUid = visit?.cardUid ?? null;
    const cardUseCount = cardUid ? cardUseCounts.get(cardUid) ?? 1 : 0;
    return {
      id: sale.id,
      kind: sale.kind,
      amount: money(sale.amount) as string,
      paymentMethod: sale.paymentMethod,
      description: sale.description,
      employeeId: sale.employeeId,
      employeeName: sale.employee?.name ?? null,
      employeeEmail: sale.employee?.email ?? null,
      visitId: visit?.id ?? null,
      visitNumber: visit?.number ?? null,
      guestName: visit?.guestName ?? null,
      cardUid,
      cardUseCount,
      cardReused: cardUseCount > 1,
      extensionId: sale.extension?.id ?? null,
      extensionMinutes: sale.extension?.addedMinutes != null ? Number(sale.extension.addedMinutes) : null,
      createdAt: sale.createdAt.toISOString(),
      visit: visit
        ? {
            id: visit.id,
            number: visit.number,
            guestName: visit.guestName,
            cardUid: visit.cardUid,
            status: visit.status,
            plannedDurationMinutes: Number(visit.plannedDurationMinutes),
            startedAt: visit.startedAt.toISOString(),
            endsAt: visit.endsAt.toISOString(),
            endedAt: visit.endedAt?.toISOString() ?? null,
            openedByName: visit.openedBy?.name ?? null,
          }
        : null,
    };
  }

  private async cardUseCounts() {
    const rows = await this.prisma.visit.groupBy({
      by: ['cardUid'],
      where: { cardUid: { not: null } },
      _count: { _all: true },
    });
    const map = new Map<string, number>();
    for (const row of rows) {
      if (row.cardUid) map.set(row.cardUid, row._count._all);
    }
    return map;
  }

  async list() {
    const [items, useCounts] = await Promise.all([
      this.prisma.sale.findMany({
        include: saleInclude,
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
      this.cardUseCounts(),
    ]);
    return { items: items.map((item) => this.present(item, useCounts)) };
  }

  async accounting() {
    const [items, useCounts, activeCards] = await Promise.all([
      this.prisma.sale.findMany({
        include: saleInclude,
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
      this.cardUseCounts(),
      this.prisma.visit.count({
        where: { status: 'ACTIVE', cardUid: { not: null } },
      }),
    ]);
    const total = items.reduce((sum, item) => sum.add(item.amount), new Prisma.Decimal(0));
    const tickets = items.filter((item) => item.kind === SaleKind.TICKET);
    const extensions = items.filter((item) => item.kind === SaleKind.EXTENSION);
    const byMethod = (method: string) =>
      items
        .filter((item) => item.paymentMethod === method)
        .reduce((sum, item) => sum.add(item.amount), new Prisma.Decimal(0));

    const cardUids = new Set(
      items
        .map((item) => item.visit?.cardUid ?? item.extension?.visit?.cardUid ?? null)
        .filter((uid): uid is string => Boolean(uid)),
    );
    const reusedCards = [...useCounts.entries()]
      .filter(([, count]) => count > 1)
      .map(([cardUid, useCount]) => ({ cardUid, useCount }))
      .sort((a, b) => b.useCount - a.useCount || a.cardUid.localeCompare(b.cardUid));

    return {
      count: items.length,
      totalAmount: money(total) as string,
      ticketsCount: tickets.length,
      ticketsAmount: money(tickets.reduce((sum, item) => sum.add(item.amount), new Prisma.Decimal(0))) as string,
      extensionsCount: extensions.length,
      extensionsAmount: money(extensions.reduce((sum, item) => sum.add(item.amount), new Prisma.Decimal(0))) as string,
      cashAmount: money(byMethod('CASH')) as string,
      cardAmount: money(byMethod('CARD')) as string,
      transferAmount: money(byMethod('TRANSFER')) as string,
      cardsCount: useCounts.size,
      cardsInSales: cardUids.size,
      activeCardsCount: activeCards,
      reusedCardsCount: reusedCards.length,
      reusedCards,
      items: items.map((item) => this.present(item, useCounts)),
    };
  }

  async reset() {
    return this.prisma.$transaction(async (tx) => {
      const extensions = await tx.visitExtension.deleteMany({});
      const visits = await tx.visit.deleteMany({});
      const sales = await tx.sale.deleteMany({});
      return {
        ok: true,
        deleted: {
          extensions: extensions.count,
          visits: visits.count,
          sales: sales.count,
        },
      };
    });
  }

  private periodRange(period: string) {
    const now = new Date();
    const end = now;
    const start = new Date(now);
    if (period === 'today') {
      start.setHours(0, 0, 0, 0);
    } else if (period === 'week') {
      start.setDate(start.getDate() - 6);
      start.setHours(0, 0, 0, 0);
    } else if (period === 'month') {
      start.setDate(start.getDate() - 29);
      start.setHours(0, 0, 0, 0);
    } else {
      return { start: null as Date | null, end, label: 'all' as const };
    }
    return { start, end, label: period as 'today' | 'week' | 'month' };
  }

  async stats(period = 'week') {
    const range = this.periodRange(period);
    const saleWhere = range.start ? { createdAt: { gte: range.start, lte: range.end } } : undefined;
    const visitWhere = range.start ? { startedAt: { gte: range.start, lte: range.end } } : undefined;

    const [sales, visits, openVisits, useCounts] = await Promise.all([
      this.prisma.sale.findMany({
        where: saleWhere,
        include: {
          employee: true,
          visit: { include: { tariff: true } },
          extension: { include: { visit: { include: { tariff: true } } } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.visit.findMany({
        where: visitWhere,
        include: { tariff: true, sale: true },
      }),
      this.prisma.visit.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.cardUseCounts(),
    ]);

    const sum = (items: typeof sales) =>
      items.reduce((acc, item) => acc.add(item.amount), new Prisma.Decimal(0));
    const tickets = sales.filter((item) => item.kind === SaleKind.TICKET);
    const extensions = sales.filter((item) => item.kind === SaleKind.EXTENSION);
    const byMethod = (method: string) =>
      money(sum(sales.filter((item) => item.paymentMethod === method))) as string;

    const dayKey = (date: Date) => {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    };

    const dailyMap = new Map<string, { amount: Prisma.Decimal; count: number }>();
    if (range.start) {
      const cursor = new Date(range.start);
      cursor.setHours(0, 0, 0, 0);
      const last = new Date(range.end);
      last.setHours(0, 0, 0, 0);
      while (cursor <= last) {
        dailyMap.set(dayKey(cursor), { amount: new Prisma.Decimal(0), count: 0 });
        cursor.setDate(cursor.getDate() + 1);
      }
    }
    for (const sale of sales) {
      const key = dayKey(sale.createdAt);
      const row = dailyMap.get(key) ?? { amount: new Prisma.Decimal(0), count: 0 };
      row.amount = row.amount.add(sale.amount);
      row.count += 1;
      dailyMap.set(key, row);
    }
    const daily = [...dailyMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, row]) => ({
        date,
        count: row.count,
        amount: money(row.amount) as string,
      }));

    const tariffMap = new Map<string, { name: string; count: number; amount: Prisma.Decimal }>();
    for (const visit of visits) {
      const name = visit.tariff?.name ?? 'Без тарифа';
      const key = visit.tariffId ?? 'none';
      const row = tariffMap.get(key) ?? { name, count: 0, amount: new Prisma.Decimal(0) };
      row.count += 1;
      if (visit.sale) row.amount = row.amount.add(visit.sale.amount);
      tariffMap.set(key, row);
    }
    const topTariffs = [...tariffMap.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 8)
      .map((row) => ({
        name: row.name,
        tickets: row.count,
        amount: money(row.amount) as string,
      }));

    const employeeMap = new Map<string, { name: string; count: number; amount: Prisma.Decimal }>();
    for (const sale of sales) {
      const key = sale.employeeId;
      const row = employeeMap.get(key) ?? {
        name: sale.employee?.name ?? 'Сотрудник',
        count: 0,
        amount: new Prisma.Decimal(0),
      };
      row.count += 1;
      row.amount = row.amount.add(sale.amount);
      employeeMap.set(key, row);
    }
    const topEmployees = [...employeeMap.values()]
      .sort((a, b) => Number(b.amount) - Number(a.amount))
      .slice(0, 8)
      .map((row) => ({
        name: row.name,
        operations: row.count,
        amount: money(row.amount) as string,
      }));

    const statusCount = Object.fromEntries(
      openVisits.map((row) => [row.status, row._count._all]),
    ) as Record<string, number>;

    const reusedCards = [...useCounts.entries()]
      .filter(([, count]) => count > 1)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([cardUid, useCount]) => ({ cardUid, useCount }));

    return {
      period: range.label,
      from: range.start?.toISOString() ?? null,
      to: range.end.toISOString(),
      summary: {
        operations: sales.length,
        totalAmount: money(sum(sales)) as string,
        ticketsCount: tickets.length,
        ticketsAmount: money(sum(tickets)) as string,
        extensionsCount: extensions.length,
        extensionsAmount: money(sum(extensions)) as string,
        averageCheck:
          sales.length > 0
            ? money(sum(sales).div(sales.length)) as string
            : '0.00',
        cashAmount: byMethod('CASH'),
        cardAmount: byMethod('CARD'),
        transferAmount: byMethod('TRANSFER'),
        otherAmount: byMethod('OTHER'),
      },
      visits: {
        opened: visits.length,
        active: statusCount.ACTIVE ?? 0,
        expired: statusCount.EXPIRED ?? 0,
        completed: statusCount.COMPLETED ?? 0,
      },
      cards: {
        unique: useCounts.size,
        reused: reusedCards.length,
        top: reusedCards,
      },
      daily,
      topTariffs,
      topEmployees,
    };
  }
}
