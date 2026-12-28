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
  expect(selectBestLocationFix([inaccurate, acceptable, precise])).toEqual({ position: precise, accuracy: 8 });
});

test("preserves the best available reading when all readings exceed the UI threshold", () => {
  const acceptable = { coords: { accuracy: 32 } };
  const inaccurate = { coords: { accuracy: 74 } };
  expect(selectBestLocationFix([acceptable, inaccurate])).toEqual({ position: acceptable, accuracy: 32 });
});

test("prefers a known accuracy over an unknown reading in either order", () => {
  const unknownAccuracy = { coords: { accuracy: null } };
  const inaccurate = { coords: { accuracy: 74 } };
  expect(selectBestLocationFix([unknownAccuracy, inaccurate])).toEqual({ position: inaccurate, accuracy: 74 });
  expect(selectBestLocationFix([inaccurate, unknownAccuracy])).toEqual({ position: inaccurate, accuracy: 74 });
});

test("rejects negative, infinite and NaN accuracy values", () => {
  const invalid = { coords: { accuracy: -1 } };
  const infinite = { coords: { accuracy: Number.POSITIVE_INFINITY } };
  const notANumber = { coords: { accuracy: Number.NaN } };
  const valid = { coords: { accuracy: 21 } };
  expect(selectBestLocationFix([invalid, infinite, notANumber, valid])).toEqual({ position: valid, accuracy: 21 });
});
