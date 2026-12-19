import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
const checks = [
  ["uses an animated native bottom sheet", source.includes("RNAnimated.spring") && source.includes("customerSearchSheetHeight")],
  ["upward drag expands the search panel", /gesture\\.dy\\s*<\\s*-28\\)\\s*setCustomerSearchSheet\\(true\\)/.test(source)],
  ["downward drag collapses the search panel", /gesture\\.dy\\s*>\\s*28\\)\\s*setCustomerSearchSheet\\(false\\)/.test(source)],
  ["collapsed panel leaves most of the map visible", source.includes("outputRange: [126, Math.min(windowHeight * 0.64, 720)]")],
  ["service requests identify the technician and requested service", source.includes("البحث عن أقرب فني") && source.includes("request.services?.name_ar")],
  ["normal taxi requests identify the driver", source.includes('"البحث عن أقرب سائق"')],
  ["large vehicle requests identify the carrier", source.includes('"البحث عن أقرب ناقل"') && source.includes('"ناقل حمولة"')],
  ["urgent search action remains available", source.includes("setUrgentSearchBusy(true)") && source.includes("service_urgency_enabled")],
  ["cancel search action remains available", source.includes('onPress={() => setShowCancelSheet(true)}') && source.includes("إلغاء البحث")],
  ["live nearby-provider pins remain connected", source.includes("nearbyProviderPins.length") && source.includes("find_nearby_provider_map_pins")],
];

for (const [name, passed] of checks) console.log((passed ? "PASS " : "FAIL ") + name);
assert.ok(checks.every(([, passed]) => passed), "Customer search-sheet regression checks failed.");
console.log(`\\n${checks.length} customer search-sheet regression checks passed.`);
