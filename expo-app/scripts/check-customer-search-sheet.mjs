import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
const requestEntry = readFileSync(new URL("../app/request/new.tsx", import.meta.url), "utf8");
const trackingMapRenderer = readFileSync(new URL("../src/components/mamnoon-map.tsx", import.meta.url), "utf8");
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const sheet = read("../src/components/mamnoon-search/mamnoon-search-sheet.tsx");
const scene = read("../src/components/mamnoon-search/search-lens-scene.tsx");
const checks = [
  ["search screen mounts the shared Mamnoon search sheet", source.includes("<MamnoonSearchSheet") && !source.includes("TREASURE_MAP_IMAGE")],
  ["search artwork is bundled and needs no live map or key", scene.includes("najaf-scene.webp") && !/https?:\/\/|API_KEY|MapView/.test(scene)],
  ["sheet follows the pan gesture through the state machine", sheet.includes("PanResponder") && sheet.includes("nextSearchSheetMode(modeRef.current, g.dy, g.vy)")],
  ["new request resets to the normal mode", source.includes("resetKey={request.id}") && sheet.includes('snapTo("normal")')],
  ["cancel is shown in compact mode only", sheet.includes("{compact && (") && sheet.indexOf("onPress={onCancel}") > sheet.indexOf("{compact && (")],
  ["hidden mode unmounts the scene and offers restore", sheet.indexOf('mode === "hidden"') < sheet.indexOf("<SearchLensScene") && sheet.includes('testID="search-restore"')],
  ["compact details keep route, fare and safety guidance", source.includes("request.pickup_text") && source.includes("request.dest_text") && source.includes("customerTripPrice") && source.includes("customerTripSafetyNote")],
  ["cancel stays connected to the cancellation flow", source.includes("onCancel={cancelRequest}") && source.includes("إلغاء الرحلة")],
  ["live geographic map remains independent of the artwork", source.includes("<MapView") && source.includes("<Polyline") && source.includes("callMamnoonMapsApi")],
  ["urgent search action remains connected to the request", source.includes("onUrgent={handleRequestUrgencyPress}") && source.includes("applyRequestUrgency(2)") && source.includes("apply_request_urgency")],
  ["new customer request uses the native Google Maps SDK with the standard road map", requestEntry.includes('from "react-native-maps"') && requestEntry.includes("provider={PROVIDER_GOOGLE}") && requestEntry.includes('mapType="standard"')],
  ["customer live search and tracking map use Google Maps with the standard road map", source.includes('from "react-native-maps"') && source.includes("provider={PROVIDER_GOOGLE}") && source.includes('mapType="standard"') && !source.includes('from "@/components/mamnoon-map"')],
  ["trip-change map selection reads coordinates from the native map press event", source.includes("event.nativeEvent.coordinate")],
  ["Google map is only mounted when the public Maps key is configured", requestEntry.includes("Boolean(process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY)")],
  ["request entry no longer uses the MapLibre compatibility renderer", !requestEntry.includes('from "@/components/mamnoon-map"')],
  ["the legacy MapLibre renderer remains available for other map contexts", trackingMapRenderer.includes("tiles.openfreemap.org/styles/liberty") && trackingMapRenderer.includes("function TreasureMagnifier")],
  ["accepted tracking sheet keeps driver, vehicle, plate and contact actions in the same persistent card", source.includes("acceptedMapMode &&") && source.includes("otherProfile.full_name") && source.includes("vehicleDetails.vehicle_plate") && source.includes("callMamnoonPhone") && source.includes("personQuickActions") && source.includes("المحادثة")],
  ["accepted tracking sheet retains wallet and ZainCash payment actions", source.includes("payRequestFromWallet") && source.includes("payRequestWithZainCash") && source.includes("paymentCompact")],
  ["accepted tracking sheet shows the authoritative customer wallet balance", source.includes('rpc("get_my_account_wallet")') && source.includes("customerWalletBalance.toLocaleString") && source.includes("رصيد محفظتك")],
  ["route line follows roads with a street-width blue stroke and white casing", source.includes('strokeColor="#FFFFFF" strokeWidth={18}') && source.includes('strokeColor="#123BFA" strokeWidth={12}')],
  ["service requests retain technician and requested-service identification", source.includes("البحث عن أقرب فني") && source.includes("request.services?.name_ar")],
  ["normal taxi requests retain driver-search identification", source.includes("\"البحث عن أقرب سائق\"")],
  ["large-vehicle requests retain carrier-search identification", source.includes("\"البحث عن أقرب ناقل\"") && source.includes("\"ناقل حمولة\"")],
  ["nearby-provider geographic pins remain connected to the location-map query", source.includes("nearbyProviderPins.length") && source.includes("find_nearby_provider_map_pins")],
];

for (const [name, passed] of checks) console.log((passed ? "PASS " : "FAIL ") + name);
assert.ok(checks.every(([, passed]) => passed), "Customer search-sheet regression checks failed.");
console.log(`\\n${checks.length} customer search-sheet regression checks passed.`);
