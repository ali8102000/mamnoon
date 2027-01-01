import { describe, expect, test } from "bun:test";
import { nextSearchSheetMode as next } from "./search-sheet-state.js";

describe("search sheet state machine", () => {
  test("drag up: hidden -> normal -> compact", () => {
    expect(next("hidden", -80)).toBe("normal");
    expect(next("normal", -80)).toBe("compact");
    expect(next("compact", -80)).toBe("compact");
  });
  test("drag down: compact -> normal -> hidden", () => {
    expect(next("compact", 80)).toBe("normal");
    expect(next("normal", 80)).toBe("hidden");
    expect(next("hidden", 80)).toBe("hidden");
  });
  test("small drags are ignored, flicks count", () => {
    expect(next("normal", 10, 0.1)).toBe("normal");
    expect(next("normal", 12, 0.9)).toBe("hidden");
    expect(next("normal", -12, -0.9)).toBe("compact");
  });
});
