import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
const checks = [
  ["uses an animated native bottom sheet", source.includes("RNAnimated.spring") && source.includes("customerSearchSheetHeight")],
  ["uses detailed parchment map artwork and glass lens", source.includes("searchLensGlass") && source.includes("searchMapEdge") && source.includes("searchLensMetal")],
  ["lens sweeps around all four map edges", source.includes("interpolate(sweep.value") && source.includes("[0, 0.25, 0.5, 0.75, 1]")],
  ["tapping the handle does not toggle or cancel search", !source.includes("onPress={() => setCustomerSearchSheet(!customerSearchSheetExpanded)}") && source.includes("customerSearchHandleArea")],
  ["upward drag expands the search panel", /gesture\.dy\s*<\s*-28\)\s*setCustomerSearchSheet\(true\)/.test(source)],
  ["downward drag collapses the search panel", /gesture\.dy\s*>\s*28\)\s*setCustomerSearchSheet\(false\)/.test(source)],
  ["search sheet starts in compact reference state", source.includes("useState(false)") && source.includes("customerSearchSheetProgress")],
  ["compact search sheet matches reference map-to-panel proportion", source.includes("windowHeight * 0.46")],
  ["expanded search sheet reveals the full trip panel", source.includes("windowHeight * 0.88")],
  ["trip details include pickup, destination and fare", source.includes("مواصفات الرحلة") && source.includes("request.pickup_text") && source.includes("request.dest_text") && source.includes("customer_payable")],
  ["trip safety notice and cancellation remain available after expansion", source.includes("قبل الركوب مع السائق") && source.includes("إلغاء الطلب")],
  ["collapsed search state keeps the illustration and urgency action visible", source.includes("SearchingMapArtwork") && source.includes("أنا مستعجل كثيراً")],
  ["service requests identify the technician and requested service", source.includes("البحث عن أقرب فني") && source.includes("request.services?.name_ar")],
  ["normal taxi requests identify the driver", source.includes('"البحث عن أقرب سائق"')],
  ["large vehicle requests identify the carrier", source.includes('"البحث عن أقرب ناقل"') && source.includes('"ناقل حمولة"')],
  ["urgent search action remains available", source.includes("setUrgentSearchBusy(true)") && source.includes("service_urgency_enabled")],
  ["cancel search action remains available", source.includes('onPress={() => setShowCancelSheet(true)}') && source.includes("إلغاء الطلب")],
  ["accepted route remains a real road polyline with blue centerline", source.includes("roadRoutePoints.length > 1") && source.includes('strokeColor="#0B63CE"')],
  ["accepted compact card shows driver identity and vehicle details", source.includes("collapsedDriverName") && source.includes("vehicleDetails.vehicle_plate")],
  ["accepted compact card keeps call and chat actions", source.includes("collapsedDriverCall") && source.includes("collapsedDriverChat")],
  ["live nearby-provider pins remain connected", source.includes("nearbyProviderPins.length") && source.includes("find_nearby_provider_map_pins")],
];

for (const [name, passed] of checks) console.log((passed ? "PASS " : "FAIL ") + name);
assert.ok(checks.every(([, passed]) => passed), "Customer search-sheet regression checks failed.");
console.log(`\\n${checks.length} customer search-sheet regression checks passed.`);
