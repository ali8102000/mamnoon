import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const callback = readFileSync(resolve(here, "../../supabase/functions/zaincash-callback/index.ts"), "utf8");
const payment = readFileSync(resolve(here, "../../supabase/functions/zaincash-create-payment/index.ts"), "utf8");

assert.ok(callback.includes('appPath!=="/profile"') && callback.includes("invalid_return_path"), "callback must allow only the wallet or UUID request path");
assert.ok(callback.includes('appPath!=="/profile"') && callback.includes("invalid_return_path"), "callback must allow only the wallet or UUID request path");
assert.match(callback, /new URL\(\"mamnoon:\/\/\"\+route\)/);
assert.match(callback, /candidate\.searchParams\.forEach/);
assert.doesNotMatch(callback, /const finalUrl=candidate/);
assert.match(payment, /language:\"ar\"/);
assert.doesNotMatch(payment, /language:\"Ar\"/);

console.log("ZainCash callback app deep-link and Arabic locale checks passed.");
