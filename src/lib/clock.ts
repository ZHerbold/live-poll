// Whole seconds left on a question's timer, or null when it has no timer. Never below 0.
export function secondsLeft(startedAt: string | null, limit: number | null, now: number): number | null {
  if (!startedAt || !limit) return null;
  return Math.max(0, Math.min(limit, Math.ceil((Date.parse(startedAt) + limit * 1000 - now) / 1000)));
}
