import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");

assert.match(source, /\[urgencyField\]: true/, "The urgent action must only enable the dispatch-priority flag.");
assert.doesNotMatch(source, /apply_request_urgency|cancel_request_urgency|applyRequestUrgency|cancelRequestUrgency/, "The urgency screen must not call price-changing urgency RPCs.");

const urgentActionStart = source.indexOf('const urgencyField = request.type === "taxi"');
assert.notEqual(urgentActionStart, -1, "The customer urgency action must exist.");
const urgentActionEnd = source.indexOf('setUrgentSearchBusy(false)', urgentActionStart);
assert.notEqual(urgentActionEnd, -1, "The customer urgency action must finish its busy state.");
const urgentAction = source.slice(urgentActionStart, urgentActionEnd);

assert.match(urgentAction, /\.update\(\{\s*\[urgencyField\]: true\s*\}\)/, "Urgency must update only its boolean priority field.");
assert.doesNotMatch(urgentAction, /customer_price|customer_payable|price_estimate|urgency_multiplier|price_increase/, "Urgency must not alter any customer price field.");

console.log("PASS: customer urgency prioritizes dispatch without changing the request price.");
