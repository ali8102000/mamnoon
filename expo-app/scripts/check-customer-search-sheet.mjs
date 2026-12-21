import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
const checks = [
  ["uses an animated native bottom sheet", source.includes("RNAnimated.spring") && source.includes("customerSearchSheetHeight")],
  ["shows clear bundled treasure-map artwork without a magnifier or blur", (() => {
    const mapStart = source.indexOf("function SearchingMapArtwork()");
    const mapEnd = source.indexOf("\\ntype Coordinates", mapStart);
    const mapArtwork = source.slice(mapStart, mapEnd);
    return mapStart >= 0 && mapEnd > mapStart
      && mapArtwork.includes("source={{ uri: TREASURE_MAP_IMAGE }}")
      && mapArtwork.includes("fadeDuration={0}")
      && mapArtwork.includes("opacity: 1")
      && !mapArtwork.includes("lensStyle")
      && !mapArtwork.includes("Animated.View")
      && !mapArtwork.includes("blurRadius");
  })()],
  ["upward drag moves compact to default and default to expanded", source.includes('setCustomerSearchSheet(currentLevel === "compact" ? "default" : "expanded");')],
  ["downward drag moves expanded to default and default to compact", source.includes('setCustomerSearchSheet(currentLevel === "expanded" ? "default" : "compact");')],
  ["starts at screenshot-matched medium height with compact and expanded snap points", source.includes('useState<"compact" | "default" | "expanded">("default")') && source.includes("new RNAnimated.Value(0.5)") && source.includes("inputRange: [0, 0.5, 1]") && source.includes("Math.min(windowHeight * 0.42, 430)") && source.includes("Math.min(windowHeight * 0.88, 820)")],
  ["resets each new request to screenshot-matched medium height", source.includes('customerSearchSheetLevelRef.current = "default";') && source.includes('setCustomerSearchSheetLevel("default");') && source.includes("customerSearchSheetProgress.setValue(0.5);")],
  ["collapsed state shows a compact provider-search summary", source.includes("!customerSearchSheetExpanded ? (") && source.includes("customerSearchCollapsedRow") && source.includes("جاري البحث عن مقدم خدمة قريب")],
  ["default and expanded states reveal search artwork, urgent action and trip details", source.includes("!customerSearchSheetExpanded ? (") && source.includes("<SearchingMapArtwork />") && source.includes("أنا مستعجل كثيراً") && source.includes("مواصفات الرحلة")],
  ["expanded sheet includes route endpoints, fare and safety guidance", source.includes("request.pickup_text") && source.includes("request.dest_text") && source.includes("customerTripPrice") && source.includes("customerTripSafetyNote")],
  ["expanded sheet retains cancellation action", source.includes("setShowCancelSheet(true)") && source.includes("إلغاء الطلب")],
  ["accepted collapsed tracking sheet shows driver, vehicle, plate and contact actions", source.includes("collapsedDriverCard") && source.includes("otherProfile.full_name") && source.includes("vehicleDetails.vehicle_plate") && source.includes("callMamnoonPhone") && source.includes("مراسلة السائق")],
  ["accepted collapsed tracking sheet retains payment action", source.includes("collapsedPaymentRow") && source.includes("payRequestFromWallet") && source.includes("مبلغ الرحلة")],
  ["accepted tracking sheet shows the authoritative customer wallet balance", source.includes('rpc("get_my_account_wallet")') && source.includes("customerWalletBalance.toLocaleString") && source.includes("رصيد محفظتك")],
  ["route line follows roads with a street-width blue stroke and white casing", source.includes('strokeColor="#FFFFFF" strokeWidth={18}') && source.includes('strokeColor="#123BFA" strokeWidth={12}')],
  ["service requests identify the technician and requested service", source.includes("البحث عن أقرب فني") && source.includes("request.services?.name_ar")],
  ["normal taxi requests identify the driver", source.includes('"البحث عن أقرب سائق"')],
  ["large vehicle requests identify the carrier", source.includes('"البحث عن أقرب ناقل"') && source.includes('"ناقل حمولة"')],
  ["urgent search action remains connected to the request", source.includes("handleRequestUrgencyPress") && source.includes("applyRequestUrgency(2)") && source.includes("apply_request_urgency")],
  ["live nearby-provider pins remain connected", source.includes("nearbyProviderPins.length") && source.includes("find_nearby_provider_map_pins")],
];

for (const [name, passed] of checks) console.log((passed ? "PASS " : "FAIL ") + name);
assert.ok(checks.every(([, passed]) => passed), "Customer search-sheet regression checks failed.");
console.log(`\\n${checks.length} customer search-sheet regression checks passed.`);
