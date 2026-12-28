import { describe, expect, it, mock } from "bun:test";
import { isLatestRequestLoad, mergeRequestSnapshot, parseProviderReputation, runRequestLoader } from "./request-loader-safety.ts";

describe("runRequestLoader", () => {
  it("runs the loader and always finishes on success", async () => {
    const task = mock(async () => undefined);
    const onError = mock((_error) => undefined);
    const onFinally = mock(() => undefined);
    await runRequestLoader(task, onError, onFinally);
    expect(task).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(onFinally).toHaveBeenCalledTimes(1);
  });

  it("contains asynchronous failures and always finishes", async () => {
    const failure = new Error("temporary Supabase network failure");
    const task = mock(async () => { throw failure; });
    const onError = mock((_error) => undefined);
    const onFinally = mock(() => undefined);
    await runRequestLoader(task, onError, onFinally);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(onFinally).toHaveBeenCalledTimes(1);
  });
});

describe("isLatestRequestLoad", () => {
  it("rejects an older response after a newer refresh starts", () => {
    expect(isLatestRequestLoad(4, 5)).toBe(false);
  });

  it("accepts only the latest request snapshot", () => {
    expect(isLatestRequestLoad(5, 5)).toBe(true);
  });
});


describe("parseProviderReputation", () => {
  it("parses the public provider reputation response", () => {
    expect(parseProviderReputation({ avg_stars: 4.8, ratings_count: 24, completed_jobs: 61 })).toEqual({
      averageStars: 4.8,
      ratingsCount: 24,
      completedTrips: 61,
    });
  });

  it("does not show a default five-star score without ratings", () => {
    expect(parseProviderReputation({ avg_stars: 5, ratings_count: 0, completed_jobs: 0 })).toBeNull();
  });

  it("rejects malformed reputation payloads", () => {
    expect(parseProviderReputation({ avg_stars: "unknown", ratings_count: 2, completed_jobs: 3 })).toBeNull();
  });
});

describe("mergeRequestSnapshot", () => {
  it("ignores stale searching and pending snapshots after acceptance", () => {
    const accepted = { id: "r1", status: "accepted", provider_id: "driver-1", price: 12000 };
    expect(mergeRequestSnapshot(accepted, { id: "r1", status: "searching", provider_id: null, price: 0 })).toBe(accepted);
    expect(mergeRequestSnapshot(accepted, { id: "r1", status: "pending", provider_id: null })).toBe(accepted);
  });

  it("does not mix snapshots when the route changes to another request", () => {
    const current = { id: "r1", status: "accepted", provider_id: "driver-1" };
    const next = { id: "r2", status: "searching", provider_id: null };
    expect(mergeRequestSnapshot(current, next)).toBe(next);
  });

  it("keeps in-progress state when a delayed accepted snapshot arrives", () => {
    const current = { id: "r1", status: "in_progress", provider_id: "driver-1" };
    expect(mergeRequestSnapshot(current, { id: "r1", status: "accepted", provider_id: "driver-1" })).toBe(current);
  });

  it("allows forward transitions to in-progress and completed", () => {
    const accepted = { id: "r1", status: "accepted" };
    expect(mergeRequestSnapshot(accepted, { id: "r1", status: "in_progress" })?.status).toBe("in_progress");
    expect(mergeRequestSnapshot(accepted, { id: "r1", status: "completed" })?.status).toBe("completed");
  });

  it("keeps terminal states against delayed non-terminal snapshots", () => {
    const completed = { id: "r1", status: "completed" };
    const cancelled = { id: "r1", status: "cancelled" };
    expect(mergeRequestSnapshot(completed, { id: "r1", status: "searching" })).toBe(completed);
    expect(mergeRequestSnapshot(cancelled, { id: "r1", status: "accepted" })).toBe(cancelled);
  });

  it("does not replace an existing request with an empty response", () => {
    const current = { id: "r1", status: "accepted" };
    expect(mergeRequestSnapshot(current, null)).toBe(current);
  });
});
