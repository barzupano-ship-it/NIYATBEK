import { Prisma } from '@prisma/client';

export function remainingOrOverdueSeconds(endsAt: Date, now: Date): number {
  return Math.floor((endsAt.getTime() - now.getTime()) / 1000);
}

export function ratePerMinute(params: {
  debtPerMinute?: Prisma.Decimal | string | number | null;
  tariffPrice?: Prisma.Decimal | string | number | null;
  tariffDurationMinutes?: Prisma.Decimal | string | number | null;
  saleAmount?: Prisma.Decimal | string | number | null;
  plannedDurationMinutes?: Prisma.Decimal | string | number | null;
}): number | null {
  const debtRate = params.debtPerMinute != null ? Number(params.debtPerMinute) : NaN;
  if (Number.isFinite(debtRate) && debtRate > 0) {
    return debtRate;
  }

  const tariffPrice = params.tariffPrice != null ? Number(params.tariffPrice) : NaN;
  const tariffMinutes = params.tariffDurationMinutes != null ? Number(params.tariffDurationMinutes) : NaN;
  if (Number.isFinite(tariffPrice) && tariffPrice >= 0 && Number.isFinite(tariffMinutes) && tariffMinutes > 0) {
    return tariffPrice / tariffMinutes;
  }

  const saleAmount = params.saleAmount != null ? Number(params.saleAmount) : NaN;
  const planned = params.plannedDurationMinutes != null ? Number(params.plannedDurationMinutes) : NaN;
  if (Number.isFinite(saleAmount) && saleAmount >= 0 && Number.isFinite(planned) && planned > 0) {
    return saleAmount / planned;
  }

  return null;
}

/** Bill whole started minutes of overtime (1s overdue => 1 minute). */
export function overdueBillableMinutes(overdueSeconds: number): number {
  if (overdueSeconds <= 0) return 0;
  return Math.ceil(overdueSeconds / 60);
}

export function debtAmount(overdueSeconds: number, perMinute: number | null): string {
  if (!perMinute || overdueSeconds <= 0) return '0.00';
  return (overdueBillableMinutes(overdueSeconds) * perMinute).toFixed(2);
}
