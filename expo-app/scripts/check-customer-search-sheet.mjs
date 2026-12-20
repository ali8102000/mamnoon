import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
const checks = [
  ["uses an animated native bottom sheet", source.includes("RNAnimated.spring") && source.includes("customerSearchSheetHeight")],
  ["uses detailed parchment map artwork and glass lens", source.includes("searchLensGlass") && source.includes("searchMapEdge") && source.includes("searchLensMetal")],
  ["lens sweeps around all four map edges", source.includes("interpolate(sweep.value") && source.includes("[0, 0.25, 0.5, 0.75, 1]")],
  ["upward drag expands the search panel", source.includes("if (gesture.dy < -28) setCustomerSearchSheet(true);")],
  ["downward drag collapses the search panel", source.includes("else if (gesture.dy > 28) setCustomerSearchSheet(false);")],
  ["starts with a large map and a partially visible search sheet", source.includes("useState(false);") && source.includes("new RNAnimated.Value(0)") && source.includes("outputRange: [Math.min(windowHeight * 0.43, 390), Math.min(windowHeight * 0.88, 820)]")],
  ["resets search sheet to compact state for each request status", source.includes("setCustomerSearchSheetExpanded(false);") && source.includes("customerSearchSheetProgress.setValue(0);")],
  ["collapsed search sheet keeps request details hidden until swipe-up", source.includes("customerSearchSheetExpanded && (") && source.includes("اسحب للأعلى لعرض تفاصيل الطلب والخيارات")],
  ["search sheet always shows search status and reveals details on expansion", source.includes("<SearchingMapArtwork />") && source.includes("أنا مستعجل كثيراً") && source.includes("customerSearchSheetExpanded && (") && source.includes("مواصفات الرحلة")],
  ["expanded sheet includes route endpoints, fare and safety guidance", source.includes("request.pickup_text") && source.includes("request.dest_text") && source.includes("customerTripPrice") && source.includes("customerTripSafetyNote")],
  ["expanded sheet retains cancellation action", source.includes("setShowCancelSheet(true)") && source.includes("إلغاء الطلب")],
  ["accepted collapsed tracking sheet shows driver, vehicle, plate and contact actions", source.includes("collapsedDriverCard") && source.includes("acceptedDriverReferenceRow") && source.includes("acceptedPlateCard") && source.includes("otherProfile.full_name") && source.includes("vehicleDetails?.vehicle_plate") && source.includes("callMamnoonPhone") && source.includes("مراسلة السائق")],
  ["accepted collapsed tracking sheet retains payment action", source.includes("collapsedPaymentRow") && source.includes("payRequestFromWallet") && source.includes("مبلغ الرحلة")],
  ["accepted tracking sheet shows the authoritative customer wallet balance", source.includes('rpc("get_my_account_wallet")') && source.includes("customerWalletBalance.toLocaleString") && source.includes("رصيد محفظتك")],
  ["route line follows roads with a street-width blue stroke and white casing", source.includes('strokeColor="#FFFFFF" strokeWidth={18}') && source.includes('strokeColor="#123BFA" strokeWidth={12}')],
  ["service requests identify the technician and requested service", source.includes("البحث عن أقرب فني") && source.includes("request.services?.name_ar")],
  ["normal taxi requests identify the driver", source.includes('"البحث عن أقرب سائق"')],
  ["large vehicle requests identify the carrier", source.includes('"البحث عن أقرب ناقل"') && source.includes('"ناقل حمولة"')],
  ["urgent search action remains connected to the request", source.includes("setUrgentSearchBusy(true)") && source.includes("service_urgency_enabled")],
  ["live nearby-provider pins remain connected", source.includes("nearbyProviderPins.length") && source.includes("find_nearby_provider_map_pins")],
];

for (const [name, passed] of checks) console.log((passed ? "PASS " : "FAIL ") + name);
assert.ok(checks.every(([, passed]) => passed), "Customer search-sheet regression checks failed.");
console.log(`\\n${checks.length} customer search-sheet regression checks passed.`);
