import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const requestScreen = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");

function assertWorkletHelper(name) {
  const helper = requestScreen.match(
    new RegExp(`const ${name} = \\(progress: number\\) => \\{([\\s\\S]*?)\\n  \\};`),
  );

  assert.ok(helper, `${name} helper must remain a named function block`);
  assert.match(
    helper[1],
    /^\\s*["']worklet["'];/m,
    `${name} must be compiled as a UI-runtime worklet before being called by useAnimatedStyle`,
  );
}

assertWorkletHelper("lensX");
assertWorkletHelper("lensY");
assert.match(requestScreen, /lensX\\(sweep\\.value\\)/, "search lens animation must use the worklet-safe X helper");
assert.match(requestScreen, /lensY\\(sweep\\.value\\)/, "search lens animation must use the worklet-safe Y helper");

console.log("Worklet runtime crash regression checks passed.");
