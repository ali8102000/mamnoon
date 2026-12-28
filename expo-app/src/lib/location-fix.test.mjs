import assert from "node:assert/strict";
import { selectBestLocationFix } from "../src/lib/location-fix.ts";

const precise = { coords: { accuracy: 8 } };
const acceptable = { coords: { accuracy: 32 } };
const inaccurate = { coords: { accuracy: 74 } };

assert.deepEqual(selectBestLocationFix([]), {
  position: null,
  accuracy: Number.POSITIVE_INFINITY,
});

assert.deepEqual(selectBestLocationFix([inaccurate, acceptable, precise]), {
  position: precise,
  accuracy: 8,
});

assert.deepEqual(selectBestLocationFix([acceptable, inaccurate]), {
  position: acceptable,
  accuracy: 32,
});

const unknownAccuracy = { coords: { accuracy: null } };
assert.deepEqual(selectBestLocationFix([unknownAccuracy, inaccurate]), {
  position: unknownAccuracy,
  accuracy: Number.POSITIVE_INFINITY,
});

assert.deepEqual(selectBestLocationFix([inaccurate, unknownAccuracy]), {
  position: inaccurate,
  accuracy: 74,
});

console.log("GPS best-fix selection tests passed (5 cases).");
