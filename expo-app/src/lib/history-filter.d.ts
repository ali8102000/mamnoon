export type TimestampedRequest = {
  created_at: string | null | undefined;
};

export function filterRequestsToLastHour<T extends TimestampedRequest>(
  requests: readonly T[],
  nowMs?: number,
): T[];
