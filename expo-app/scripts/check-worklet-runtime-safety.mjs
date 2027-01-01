import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const scene = readFileSync(new URL("../src/components/mamnoon-search/search-lens-scene.tsx", import.meta.url), "utf8");

for (const name of ["lensX", "lensY"]) {
  const helper = scene.match(new RegExp(`const ${name} = \\(p: number\\) => \\{([\\s\\S]*?)\\n  \\};`));
  assert.ok(helper, `${name} helper must remain a named function block`);
  assert.match(helper[1], /^\s*["']worklet["'];/m, `${name} must be a UI-runtime worklet before useAnimatedStyle calls it`);
  assert.match(scene, new RegExp(`${name}\\(progress\\.value\\)`), `${name} must drive the lens animation`);
}
console.log("Worklet runtime crash regression checks passed.");
