export function remainingSeconds(endsAt: Date, now: Date): number {
  return Math.floor((endsAt.getTime() - now.getTime()) / 1000);
}
