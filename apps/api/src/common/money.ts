import { Prisma } from '@prisma/client';

export function money(value: Prisma.Decimal | number | null | undefined): string | null {
  if (value == null) return null;
  return new Prisma.Decimal(value).toFixed(2);
}

export function decimal(value: number): Prisma.Decimal {
  return new Prisma.Decimal(value).toDecimalPlaces(2);
}
