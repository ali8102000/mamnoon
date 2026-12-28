import { expect, test } from "bun:test";
import { selectBestLocationFix } from "./location-fix.ts";

test("returns no fix when the GPS batch is empty", () => {
  expect(selectBestLocationFix([])).toEqual({
    position: null,
    accuracy: Number.POSITIVE_INFINITY,
  });
});

test("selects the candidate with the lowest reported accuracy", () => {
  const inaccurate = { coords: { accuracy: 74 } };
  const acceptable = { coords: { accuracy: 32 } };
  const precise = { coords: { accuracy: 8 } };

  expect(selectBestLocationFix([inaccurate, acceptable, precise])).toEqual({
    position: precise,
    accuracy: 8,
  });
});

test("preserves the best available reading when all readings exceed the UI threshold", () => {
  const acceptable = { coords: { accuracy: 32 } };
  const inaccurate = { coords: { accuracy: 74 } };

  expect(selectBestLocationFix([acceptable, inaccurate])).toEqual({
    position: acceptable,
    accuracy: 32,
  });
});

test("treats a missing accuracy value as unknown rather than precise", () => {
  const unknownAccuracy = { coords: { accuracy: null } };
  const inaccurate = { coords: { accuracy: 74 } };

  expect(selectBestLocationFix([unknownAccuracy, inaccurate])).toEqual({
    position: unknownAccuracy,
    accuracy: Number.POSITIVE_INFINITY,
  });
});

test("does not replace a known accuracy with a later unknown reading", () => {
  const inaccurate = { coords: { accuracy: 74 } };
  const unknownAccuracy = { coords: { accuracy: null } };

  expect(selectBestLocationFix([inaccurate, unknownAccuracy])).toEqual({
    position: inaccurate,
    accuracy: 74,
  });
});
