export function toTotalMinutes(minutes: number | string, seconds: number | string = 0) {
  const m = Number(minutes) || 0;
  const s = Number(seconds) || 0;
  return Number((m + s / 60).toFixed(4));
}

export function splitDuration(totalMinutes: number | null | undefined) {
  const totalSeconds = Math.max(0, Math.round(Number(totalMinutes || 0) * 60));
  return {
    minutes: Math.floor(totalSeconds / 60),
    seconds: totalSeconds % 60,
  };
}
