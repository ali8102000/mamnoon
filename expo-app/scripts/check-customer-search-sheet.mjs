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
  ["starts with a balanced map and half-height search sheet", source.includes("useState(false);") && source.includes("new RNAnimated.Value(0)") && source.includes("outputRange: [Math.min(windowHeight * 0.52, 460), Math.min(windowHeight * 0.88, 820)]")],
  ["expanded sheet reveals trip specifications only after upward drag", source.includes("customerTripDetails") && source.includes("{customerSearchSheetExpanded && (") && source.includes("مواصفات الرحلة")],
  ["expanded sheet includes route endpoints, fare and safety guidance", source.includes("request.pickup_text") && source.includes("request.dest_text") && source.includes("customerTripPrice") && source.includes("customerTripSafetyNote")],
  ["accepted collapsed tracking sheet shows driver, vehicle, plate and contact actions", source.includes("collapsedDriverCard") && source.includes("otherProfile.full_name") && source.includes("vehicleDetails.vehicle_plate") && source.includes("callMamnoonPhone") && source.includes("مراسلة السائق")],
  ["accepted collapsed tracking sheet retains payment action", source.includes("collapsedPaymentRow") && source.includes("payRequestFromWallet") && source.includes("مبلغ الرحلة")],
  ["route line follows roads with a street-width blue stroke and white casing", source.includes("strokeColor=\"#FFFFFF\" strokeWidth={18}") && source.includes("strokeColor=\"#123BFA\" strokeWidth={12}")],
  ["service requests identify the technician and requested service", source.includes("البحث عن أقرب فني") && source.includes("request.services?.name_ar")],
  ["normal taxi requests identify the driver", source.includes('"البحث عن أقرب سائق"')],
  ["large vehicle requests identify the carrier", source.includes('"البحث عن أقرب ناقل"') && source.includes('"ناقل حمولة"')],
  ["urgent search action remains available", source.includes("setUrgentSearchBusy(true)") && source.includes("service_urgency_enabled")],
  ["cancel request action remains available", source.includes('onPress={() => setShowCancelSheet(true)}') && source.includes("إلغاء الطلب")],
  ["live nearby-provider pins remain connected", source.includes("nearbyProviderPins.length") && source.includes("find_nearby_provider_map_pins")],
];

for (const [name, passed] of checks) console.log((passed ? "PASS " : "FAIL ") + name);
assert.ok(checks.every(([, passed]) => passed), "Customer search-sheet regression checks failed.");
console.log(`\\n${checks.length} customer search-sheet regression checks passed.`);
