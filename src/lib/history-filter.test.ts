import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const helperSource = readFileSync(
  resolve(process.cwd(), "expo-app/src/lib/history-filter.js"),
  "utf8",
).replace(/^export /gm, "");
const filterRequestsToLastHour = new Function(
  helperSource + "\nreturn filterRequestsToLastHour;",
)() as <T extends { created_at: string | null | undefined }>(
  requests: readonly T[],
  nowMs?: number,
) => T[];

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
