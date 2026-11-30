import { Visit, VisitExtension, VisitStatus, Sale, Tariff, User, PaymentMethod, SaleKind } from '@prisma/client';
import { debtAmount, ratePerMinute } from '../common/debt';
import { toNumber } from '../common/duration';
import { remainingSeconds } from '../common/remaining';

type VisitRow = Visit & {
  openedBy: User;
  closedBy: User | null;
  tariff: Tariff | null;
  sale: Sale | null;
  extensions: Array<
    VisitExtension & {
      createdBy: User;
      sale: Sale | null;
    }
  >;
};

export const visitIncludeArgs = {
  openedBy: true,
  closedBy: true,
  tariff: true,
  sale: true,
  extensions: {
    include: { createdBy: true, sale: true },
    orderBy: { createdAt: 'asc' as const },
  },
};

function presentSale(sale: Sale | null) {
  if (!sale) return null;
  return {
    id: sale.id,
    kind: sale.kind as SaleKind,
    amount: sale.amount.toFixed(2),
    paymentMethod: sale.paymentMethod as PaymentMethod,
    description: sale.description,
    createdAt: sale.createdAt.toISOString(),
  };
}

export function presentVisit(visit: VisitRow, now = new Date()) {
  const extensionMinutes = visit.extensions.reduce((sum, item) => sum + toNumber(item.addedMinutes), 0);
  const remaining = remainingSeconds(visit.endsAt, now);
  const overdueSeconds = remaining < 0 ? Math.abs(remaining) : 0;
  const planned = toNumber(visit.plannedDurationMinutes);
  const perMinute = ratePerMinute({
    debtPerMinute: visit.tariff?.debtPerMinute,
    tariffPrice: visit.tariff?.price,
    tariffDurationMinutes: visit.tariff?.durationMinutes,
    saleAmount: visit.sale?.amount,
    plannedDurationMinutes: planned,
  });
  return {
    id: visit.id,
    number: visit.number,
    guestName: visit.guestName,
    cardUid: visit.cardUid,
    status: visit.status as VisitStatus,
    plannedDurationMinutes: planned,
    extensionMinutes,
    startedAt: visit.startedAt.toISOString(),
    endsAt: visit.endsAt.toISOString(),
    endedAt: visit.endedAt?.toISOString() ?? null,
    remainingSeconds: remaining,
    overdueSeconds,
    ratePerMinute: perMinute != null ? perMinute.toFixed(4) : null,
    debtAmount: debtAmount(overdueSeconds, perMinute),
    tariff: visit.tariff
      ? {
          id: visit.tariff.id,
          name: visit.tariff.name,
          durationMinutes: visit.tariff.durationMinutes == null ? null : toNumber(visit.tariff.durationMinutes),
          price: visit.tariff.price.toFixed(2),
          debtPerMinute: String(Number(toNumber(visit.tariff.debtPerMinute).toFixed(4))),
        }
      : null,
    openedBy: { id: visit.openedBy.id, name: visit.openedBy.name },
    closedBy: visit.closedBy ? { id: visit.closedBy.id, name: visit.closedBy.name } : null,
    sale: presentSale(visit.sale),
    extensions: visit.extensions.map((item) => ({
      id: item.id,
      addedMinutes: toNumber(item.addedMinutes),
      previousEndsAt: item.previousEndsAt.toISOString(),
      newEndsAt: item.newEndsAt.toISOString(),
      createdAt: item.createdAt.toISOString(),
      createdBy: { id: item.createdBy.id, name: item.createdBy.name },
      sale: presentSale(item.sale),
    })),
  };
}
