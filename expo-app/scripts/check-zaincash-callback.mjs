import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const callback = readFileSync(resolve(here, "../../supabase/functions/zaincash-callback/index.ts"), "utf8");
const payment = readFileSync(resolve(here, "../../supabase/functions/zaincash-create-payment/index.ts"), "utf8");

assert.match(callback, /const appPath=candidate\.pathname===\"\/\"\s*\?\s*\"\/profile\"\s*:\s*candidate\.pathname/);
assert.match(callback, /appPath!==\"\/profile\"\s*&&\s*!\/\^\\\/request\\\/\[0-9a-f-\]\{36\}\$\/i\.test\(appPath\)/);
assert.match(callback, /new URL\(\"mamnoon:\/\/\"\+route\)/);
assert.match(callback, /candidate\.searchParams\.forEach/);
assert.doesNotMatch(callback, /const finalUrl=candidate/);
assert.match(payment, /language:\"ar\"/);
assert.doesNotMatch(payment, /language:\"Ar\"/);

console.log("ZainCash callback app deep-link and Arabic locale checks passed.");
