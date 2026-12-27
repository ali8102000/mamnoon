import { describe, expect, it, mock } from "bun:test";
import { isLatestRequestLoad, runRequestLoader } from "./request-loader-safety.ts";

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
  it("parses the public provider reputation response", async () => {
    const { parseProviderReputation } = await import("./request-loader-safety.ts");
    expect(parseProviderReputation({ avg_stars: 4.8, ratings_count: 24, completed_jobs: 61 })).toEqual({
      averageStars: 4.8,
      ratingsCount: 24,
      completedTrips: 61,
    });
  });

  it("does not show a default five-star score without ratings", async () => {
    const { parseProviderReputation } = await import("./request-loader-safety.ts");
    expect(parseProviderReputation({ avg_stars: 5, ratings_count: 0, completed_jobs: 0 })).toBeNull();
  });

  it("rejects malformed reputation payloads", async () => {
    const { parseProviderReputation } = await import("./request-loader-safety.ts");
    expect(parseProviderReputation({ avg_stars: "unknown", ratings_count: 2, completed_jobs: 3 })).toBeNull();
  });
});
