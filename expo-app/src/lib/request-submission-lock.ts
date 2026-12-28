export type RequestSubmissionLock = { current: boolean };

export function acquireRequestSubmissionLock(lock: RequestSubmissionLock): boolean {
  if (lock.current) return false;
  lock.current = true;
  return true;
}

export function releaseRequestSubmissionLock(lock: RequestSubmissionLock): void {
  lock.current = false;
}
