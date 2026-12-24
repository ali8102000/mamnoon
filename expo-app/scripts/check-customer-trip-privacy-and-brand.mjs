import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");

assert.match(source, /function AnimatedMamnoonMark\(\)/, "The cancellation sheet must use the branded animated Mamnoon mark.");
assert.match(source, /import mamnoonLogo from "\.\.\/\.\.\/assets\/mamnoon-logo\.png";/, "The animated mark must import the official Mamnoon logo asset.");
assert.match(source, /<Animated\.Image source=\{mamnoonLogo\}/, "The animated mark must render the official Mamnoon logo asset.");
assert.match(source, /withRepeat\(withTiming\(1\.055/, "The brand mark must have a subtle breathing animation.");
const cancelHeaderStart = source.indexOf("styles.cancelIconBadge}><AnimatedMamnoonMark />");
assert.notEqual(cancelHeaderStart, -1, "The AI sparkle must be replaced in the cancellation sheet.");
assert.doesNotMatch(source.slice(cancelHeaderStart, cancelHeaderStart + 180), /✦|sparkles|Sparkles/, "The cancellation header must not display an AI sparkle.");
assert.match(source, /stripPlusCodeFromAddress\(request\.pickup_text \|\| "موقعك الحالي"\)/, "The collapsed search header must hide the plus code.");
assert.match(source, /function stripPlusCodeFromAddress\(address: string\)/, "Plus-code hiding must be isolated in a reusable formatter.");
assert.match(source, /!customerSearchScreen && !isCustomer && \(<View/, "The customer must not see the trip code in the persistent header.");
assert.match(source, /رقم الرحلة: \{request\.request_code \|\| request\.id\.slice\(0, 8\)\.toUpperCase\(\)\}/, "The trip code must remain available inside expanded trip information.");
console.log("PASS: cancellation branding, animated logo, and customer trip-code visibility.");
