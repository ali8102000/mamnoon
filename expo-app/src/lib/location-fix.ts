export type LocationFixCandidate = {
  coords: {
    accuracy: number | null;
  };
};

export type BestLocationFix<T extends LocationFixCandidate> = {
  position: T | null;
  accuracy: number;
};

export function selectBestLocationFix<T extends LocationFixCandidate>(
  candidates: readonly T[],
): BestLocationFix<T> {
  let position: T | null = null;
  let accuracy = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    const reportedAccuracy = candidate.coords.accuracy;
    const candidateAccuracy =
      typeof reportedAccuracy === "number" &&
      Number.isFinite(reportedAccuracy) &&
      reportedAccuracy >= 0
        ? reportedAccuracy
        : Number.POSITIVE_INFINITY;

    if (position === null || candidateAccuracy < accuracy) {
      position = candidate;
      accuracy = candidateAccuracy;
    }
  }

  return { position, accuracy };
}
