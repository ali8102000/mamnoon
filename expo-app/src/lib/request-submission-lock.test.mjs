import { expect, test } from "bun:test";
import {
  acquireRequestSubmissionLock,
  releaseRequestSubmissionLock,
} from "./request-submission-lock.ts";

test("allows one submission and blocks concurrent submissions", () => {
  const lock = { current: false };

  expect(acquireRequestSubmissionLock(lock)).toBe(true);
  expect(acquireRequestSubmissionLock(lock)).toBe(false);
  expect(lock.current).toBe(true);
});

test("allows a new submission after the previous one releases the lock", () => {
  const lock = { current: false };

  expect(acquireRequestSubmissionLock(lock)).toBe(true);
  releaseRequestSubmissionLock(lock);

  expect(lock.current).toBe(false);
  expect(acquireRequestSubmissionLock(lock)).toBe(true);
});

test("keeps independent customer submissions isolated", () => {
  const first = { current: false };
  const second = { current: false };

  expect(acquireRequestSubmissionLock(first)).toBe(true);
  expect(acquireRequestSubmissionLock(second)).toBe(true);
});
