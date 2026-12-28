export type LocationFixCandidate = {
  coords: {
    accuracy: number | null;
  };
};

export type BestLocationFix<T extends LocationFixCandidate> = {
  position: T | null;
  accuracy: number;
};

/**
 * Selects the freshest GPS batch's most accurate fix without treating a
 * missing accuracy value as a precise reading.
 */
export function selectBestLocationFix<T extends LocationFixCandidate>(
  candidates: readonly T[],
): BestLocationFix<T> {
  let position: T | null = null;
  let accuracy = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    const candidateAccuracy = Number.isFinite(candidate.coords.accuracy)
      ? Number(candidate.coords.accuracy)
      : Number.POSITIVE_INFINITY;

    if (position === null || candidateAccuracy < accuracy) {
      position = candidate;
      accuracy = candidateAccuracy;
    }
  }

  return { position, accuracy };
}
