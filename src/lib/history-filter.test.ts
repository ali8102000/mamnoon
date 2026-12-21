import { describe, expect, it } from "vitest";
import { filterRequestsToLastHour } from "../../expo-app/src/lib/history-filter.js";

const NOW = Date.parse("2026-12-21T12:00:00.000Z");

describe("filterRequestsToLastHour", () => {
  it("keeps requests within the inclusive 60-minute window", () => {
    const requests = [
      { id: "boundary", created_at: "2026-12-21T11:00:00.000Z" },
      { id: "recent", created_at: "2026-12-21T11:59:00.000Z" },
      { id: "now", created_at: "2026-12-21T12:00:00.000Z" },
      { id: "old", created_at: "2026-12-21T10:59:59.999Z" },
    ];

    expect(filterRequestsToLastHour(requests, NOW).map(({ id }) => id)).toEqual([
      "boundary",
      "recent",
      "now",
    ]);
  });

  it("excludes invalid, missing, and future timestamps", () => {
    const requests = [
      { id: "invalid", created_at: "not-a-date" },
      { id: "missing", created_at: null },
      { id: "future", created_at: "2026-12-21T12:00:00.001Z" },
    ];

    expect(filterRequestsToLastHour(requests, NOW)).toEqual([]);
  });

  it("returns an empty list when the reference time is invalid", () => {
    expect(filterRequestsToLastHour([{ created_at: "2026-12-21T11:30:00.000Z" }], Number.NaN)).toEqual([]);
  });
});
