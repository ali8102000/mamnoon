export type TimestampedRequest = {
  created_at: string | null | undefined;
};

const LAST_HOUR_MS = 60 * 60 * 1000;

export function filterRequestsToLastHour<T extends TimestampedRequest>(
  requests: readonly T[],
  nowMs: number = Date.now(),
): T[] {
  if (!Number.isFinite(nowMs)) return [];

  const cutoff = nowMs - LAST_HOUR_MS;
  return requests.filter(({ created_at }) => {
    if (!created_at) return false;
    const createdAt = Date.parse(created_at);
    return Number.isFinite(createdAt) && createdAt >= cutoff && createdAt <= nowMs;
  });
}
