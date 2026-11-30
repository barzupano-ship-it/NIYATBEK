/** Minimum billable duration: 1 second, expressed in minutes. */
export const MIN_DURATION_MINUTES = 1 / 60;

export function toNumber(value: { toNumber?: () => number } | number | string | null | undefined): number {
  if (value == null) return NaN;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Number(value);
  if (typeof value.toNumber === 'function') return value.toNumber();
  return Number(value);
}

export function minutesToMs(minutes: number) {
  return Math.round(minutes * 60_000);
}

export function assertDurationMinutes(minutes?: number | null, label = 'продолжительность') {
  const value = Number(minutes);
  if (!Number.isFinite(value) || value < MIN_DURATION_MINUTES) {
    throw new Error(`Укажите ${label}`);
  }
  return value;
}
