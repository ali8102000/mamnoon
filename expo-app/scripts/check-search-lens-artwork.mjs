import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

const scene = readFileSync(new URL("../src/components/mamnoon-search/search-lens-scene.tsx", import.meta.url), "utf8");

for (const name of ["najaf-scene.webp", "palm-lens.png", "palm-lens-shadow.png", "lens-glass.png"]) {
  assert.ok(scene.includes(`assets/search/${name}`), `${name} must be bundled with require()`);
  assert.ok(statSync(new URL(`../assets/search/${name}`, import.meta.url)).size > 1000, `${name} must not be empty`);
}
assert.ok(scene.includes("const MAGNIFICATION = 2.1"), "lens must magnify the map");
assert.ok(scene.includes("radius - (lensX(progress.value) - mapLeft) * MAGNIFICATION"), "magnified map must track horizontal lens position");
assert.ok(scene.includes("radius - (lensY(progress.value) - mapTop) * MAGNIFICATION"), "magnified map must track vertical lens position");
assert.doesNotMatch(scene, /https?:\/\/|API_KEY|maps\.google|mapbox|esri/i, "artwork must not use the network or a paid map provider");
console.log("Search lens artwork checks passed.");
