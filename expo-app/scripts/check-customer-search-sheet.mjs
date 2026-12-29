import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
const requestEntry = readFileSync(new URL("../app/request/new.tsx", import.meta.url), "utf8");
const trackingMapRenderer = readFileSync(new URL("../src/components/mamnoon-map.tsx", import.meta.url), "utf8");
const artworkStart = source.indexOf("function SearchingMapArtwork()");
const artworkEnd = source.indexOf("\ntype Coordinates", artworkStart);
const artwork = source.slice(artworkStart, artworkEnd);
const assetSource = readFileSync(new URL("../assets/treasure-map-image.ts", import.meta.url), "utf8");
const checks = [
  ["new customer request uses the native Google Maps SDK with the standard road map", requestEntry.includes('from "react-native-maps"') && requestEntry.includes("provider={PROVIDER_GOOGLE}") && requestEntry.includes('mapType="standard"')],
  ["customer live search and tracking map use Google Maps with the standard road map", source.includes('from "react-native-maps"') && source.includes("provider={PROVIDER_GOOGLE}") && source.includes('mapType="standard"') && !source.includes('from "@/components/mamnoon-map"')],
  ["live geographic map does not mount the treasure magnifier overlay", !source.includes("enableTreasureMagnifier={searchingMapMode}") && source.includes("function SearchingMapArtwork()")],
  ["trip-change map selection reads coordinates from the native map press event", source.includes("event.nativeEvent.coordinate")],
  ["Google map is only mounted when the public Maps key is configured", requestEntry.includes("Boolean(process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY)")],
  ["request entry no longer uses the MapLibre compatibility renderer", !requestEntry.includes('from "@/components/mamnoon-map"')],
  ["the legacy MapLibre renderer remains available for other map contexts", trackingMapRenderer.includes("tiles.openfreemap.org/styles/liberty") && trackingMapRenderer.includes("function TreasureMagnifier")],
  ["uses an animated native bottom sheet", source.includes("RNAnimated.spring") && source.includes("customerSearchSheetHeight")],
  ["renders the bundled clear treasure map without a remote map request", artwork.includes("source={{ uri: TREASURE_MAP_IMAGE }}") && assetSource.includes("export const TREASURE_MAP_IMAGE = \"data:image/webp;base64,")],
  ["uses a genuine transparent magnifier image asset", artwork.includes("source={{ uri: SEARCH_LENS_IMAGE }}") && assetSource.includes("export const SEARCH_LENS_IMAGE = \"data:image/webp;base64,")],
  ["keeps the magnifier in an animated overlay above the stationary map", artwork.includes('position: "absolute"') && artwork.includes("source={{ uri: TREASURE_MAP_IMAGE }}")],
  ["slowly sweeps and rotates the magnifier across the full map", artwork.includes("duration: 36000") && artwork.includes("interpolate(sweep.value") && artwork.includes("translateX") && artwork.includes("translateY") && artwork.includes("sweep.value * 360")],
  ["keeps the map itself stationary", artwork.includes("source={{ uri: TREASURE_MAP_IMAGE }}") && !artwork.includes("mapStyle") && !artwork.includes("mapRotation")],
  ["upward drag moves compact to default and default to expanded", source.includes('setCustomerSearchSheet(currentLevel === "compact" ? "default" : "expanded");')],
  ["downward drag moves expanded to default and default to compact", source.includes('setCustomerSearchSheet(currentLevel === "expanded" ? "default" : "compact");')],
  ["starts at screenshot-matched medium height with compact and expanded snap points", source.includes('useState<"compact" | "default" | "expanded">("default")') && source.includes("new RNAnimated.Value(0.5)") && source.includes("inputRange: [0, 0.5, 1]") && source.includes("Math.min(windowHeight * 0.42, 430)") && source.includes("Math.min(windowHeight * 0.88, 820)")],
  ["resets each new request to screenshot-matched medium height", source.includes('customerSearchSheetLevelRef.current = "default";') && source.includes('setCustomerSearchSheetLevel("default");') && source.includes("customerSearchSheetProgress.setValue(0.5);")],
  ["collapsed state shows a compact provider-search summary", source.includes("!customerSearchSheetExpanded ? (") && source.includes("customerSearchCollapsedRow") && source.includes("جاري البحث عن مقدم خدمة قريب")],
  ["default and expanded states reveal search artwork, urgent action and trip details", source.includes("!customerSearchSheetExpanded ? (") && source.includes("<SearchingMapArtwork />") && source.includes("أنا مستعجل كثيراً") && source.includes("مواصفات الرحلة")],
  ["expanded sheet includes route endpoints, fare and safety guidance", source.includes("request.pickup_text") && source.includes("request.dest_text") && source.includes("customerTripPrice") && source.includes("customerTripSafetyNote")],
  ["expanded sheet retains cancellation action", source.includes("setShowCancelSheet(true)") && source.includes("إلغاء الطلب")],
  ["accepted tracking sheet keeps driver, vehicle, plate and contact actions in the same persistent card", source.includes("acceptedMapMode &&") && source.includes("otherProfile.full_name") && source.includes("vehicleDetails.vehicle_plate") && source.includes("callMamnoonPhone") && source.includes("personQuickActions") && source.includes("المحادثة")],
  ["accepted tracking sheet retains wallet and ZainCash payment actions", source.includes("payRequestFromWallet") && source.includes("payRequestWithZainCash") && source.includes("paymentCompact")],
  ["accepted tracking sheet shows the authoritative customer wallet balance", source.includes('rpc("get_my_account_wallet")') && source.includes("customerWalletBalance.toLocaleString") && source.includes("رصيد محفظتك")],
  ["route line follows roads with a street-width blue stroke and white casing", source.includes('strokeColor="#FFFFFF" strokeWidth={18}') && source.includes('strokeColor="#123BFA" strokeWidth={12}')],
  ["service requests retain technician and requested-service identification", source.includes("البحث عن أقرب فني") && source.includes("request.services?.name_ar")],
  ["normal taxi requests retain driver-search identification", source.includes("\"البحث عن أقرب سائق\"")],
  ["large-vehicle requests retain carrier-search identification", source.includes("\"البحث عن أقرب ناقل\"") && source.includes("\"ناقل حمولة\"")],
  ["live geographic map remains implemented independently of treasure artwork", source.includes("<MapView") && source.includes("<Polyline") && source.includes("callMamnoonMapsApi")],
  ["nearby-provider geographic pins remain connected to the location-map query", source.includes("nearbyProviderPins.length") && source.includes("find_nearby_provider_map_pins")],
  ["urgent search action remains connected to the request", source.includes("handleRequestUrgencyPress") && source.includes("applyRequestUrgency(2)") && source.includes("apply_request_urgency")],
];

for (const [name, passed] of checks) console.log((passed ? "PASS " : "FAIL ") + name);
assert.ok(checks.every(([, passed]) => passed), "Customer search-sheet regression checks failed.");
console.log(`\\n${checks.length} customer search-sheet regression checks passed.`);
