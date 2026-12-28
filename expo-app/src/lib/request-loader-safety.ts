export async function runRequestLoader(
  task: () => Promise<void>,
  onError: (error: unknown) => void,
  onFinally: () => void,
): Promise<void> {
  try {
    await task();
  } catch (error) {
    onError(error);
  } finally {
    onFinally();
  }
}
export function isLatestRequestLoad(loadSequence: number, latestSequence: number): boolean {
  return loadSequence === latestSequence;
}

const activeRequestStatuses = new Set(["accepted", "in_progress"]);

/**
 * Prevent a delayed/stale dispatch snapshot from reverting an already accepted
 * customer request back to the searching UI.
 */
export function mergeRequestSnapshot<T extends { status?: string | null }>(
  current: T | null,
  incoming: T | null,
): T | null {
  if (!incoming) return current;
  if (
    current?.status === "accepted" &&
    (incoming.status === "pending" || incoming.status === "searching")
  ) {
    return { ...incoming, ...current, ...incoming, status: current.status };
  }
  return incoming;
}

export type ProviderReputationSummary = {
  averageStars: number;
  ratingsCount: number;
  completedTrips: number;
};

export function parseProviderReputation(value: unknown): ProviderReputationSummary | null {
  const row = Array.isArray(value) ? value[0] : value;
  if (!row || typeof row !== "object") return null;
  const record = row as Record<string, unknown>;
  const averageStars = Number(record.avg_stars);
  const ratingsCount = Number(record.ratings_count);
  const completedTrips = Number(record.completed_jobs);
  if (!Number.isFinite(averageStars) || !Number.isFinite(ratingsCount) || !Number.isFinite(completedTrips)) return null;
  if (ratingsCount < 1 || averageStars < 0 || averageStars > 5 || completedTrips < 0) return null;
  return { averageStars, ratingsCount, completedTrips };
}
