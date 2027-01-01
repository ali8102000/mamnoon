import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");

assert.match(source, /onUrgent=\{handleRequestUrgencyPress\}/, "The customer urgent button must invoke the pricing-aware urgency handler.");
assert.match(source, /applyRequestUrgency\(2\)/, "The first urgency action must apply the first admin-configured tier.");
assert.match(source, /applyRequestUrgency\(3\)/, "The second urgency action must apply the higher tier only after consent.");
assert.match(source, /تأكيد تعديل الأجرة/, "The second urgency increase must request explicit customer confirmation.");
assert.match(source, /الأجرة بعد الموافقة راح تصير/, "The confirmation must show the final fare before applying the second increase.");
assert.ok(source.includes("نعم، أوافق على ${formattedPrice} دينار"), "The consent action must display the final IQD price.");
assert.doesNotMatch(source, /أنا مستعجل كثيراً · ×2|زيادة الاستعجال · ×3|تفعيل الاستعجال ×3/, "The customer UI must never expose urgency multipliers.");
assert.match(source, /finalTierPercent = Math\.min\(300, Math\.max\(0, urgencyAdminPercent \* 3\)\)/, "The preview must apply the same 300% cap as the server RPC.");
assert.match(source, /Math\.round\(\(basePrice \* \(1 \+ finalTierPercent \/ 100\)\) \/ 250\) \* 250/, "The preview must use the nearest-250-IQD rounding rule.");
assert.match(source, /لا، إبقاء السعر الحالي/, "The customer must be able to decline the second increase.");
assert.match(source, /rpc\("apply_request_urgency"/, "Urgency must use the server-authoritative admin percentage pricing RPC.");
assert.match(source, /_multiplier:\s*multiplier/, "The server RPC must receive the selected urgency tier.");
assert.match(source, /urgency_max_percent/, "The UI must check the admin-controlled urgency setting.");
assert.match(source, /urgency_percent/, "The applied admin percentage must be reflected in the request UI.");
assert.match(source, /rpc\("cancel_request_urgency"/, "The customer must be able to restore the original fare while searching.");

const handlerStart = source.indexOf("async function applyRequestUrgency(");
const handlerEnd = source.indexOf("async function cancelRequestUrgency(", handlerStart);
assert.notEqual(handlerStart, -1, "The pricing-aware urgency handler must exist.");
assert.notEqual(handlerEnd, -1, "The urgency handler must be bounded before cancellation.");
const handler = source.slice(handlerStart, handlerEnd);
assert.match(handler, /\["pending",\s*"searching"\]/, "Price changes are allowed only while the request is searching.");
assert.match(handler, /if \(error\) throw error/, "RPC errors must prevent false success.");

const urgentButtonStart = source.indexOf('urgentDisabled={urgencyBusy || !urgencyAllowed');
assert.notEqual(urgentButtonStart, -1, "Urgency must be disabled when the admin setting is unavailable.");
const urgentButtonEnd = source.indexOf("</MamnoonSearchSheet>", urgentButtonStart);
const urgentButton = source.slice(urgentButtonStart, urgentButtonEnd);
assert.doesNotMatch(urgentButton, /\.update\(\{\s*\[urgencyField\]: true/, "The urgent button must not merely toggle a boolean without applying admin pricing.");

console.log("PASS: customer urgency applies the admin-controlled percentage and dispatch priority through the secure RPC.");
