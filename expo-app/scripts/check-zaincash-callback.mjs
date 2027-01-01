import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const callback = readFileSync(resolve(here, "../../supabase/functions/zaincash-callback/index.ts"), "utf8");
const payment = readFileSync(resolve(here, "../../supabase/functions/zaincash-create-payment/index.ts"), "utf8");

assert.ok(callback.includes('appPath!=="/profile"') && callback.includes("invalid_return_path"), "callback must allow only the wallet or UUID request path");
assert.ok(callback.includes('requestPrefix="/request/"') && callback.includes("isValidRequestId"), "request deep links must be UUID validated");
assert.ok(callback.includes('new URL("mamnoon://"+route)'), "callback must return to the Mamnoon app");
assert.ok(callback.includes("candidate.origin!==safeReturn.origin"), "callback must reject external return origins");
assert.ok(payment.includes('language:"ar"'), "ZainCash locale must use the supported lowercase Arabic code");
assert.ok(!payment.includes('language:"Ar"'), "legacy locale casing must not return");

console.log("ZainCash callback app deep-link and Arabic locale checks passed.");
