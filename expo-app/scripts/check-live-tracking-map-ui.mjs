import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const map = readFileSync(new URL("../src/components/mamnoon-map.tsx", import.meta.url), "utf8");
const screen = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
const chatScreen = readFileSync(new URL("../app/request/chat/[id].tsx", import.meta.url), "utf8");
const gpsFilter = readFileSync(new URL("../src/lib/live-location-filter.ts", import.meta.url), "utf8");
const proxy = readFileSync(new URL("../../supabase/functions/maps-proxy/index.ts", import.meta.url), "utf8");

assert.match(map, /tiles\.openfreemap\.org\/styles\/liberty/, "map must use a visible road basemap");
assert.match(map, /export function Polyline/, "map renderer must expose a real geographic polyline");
assert.match(map, /LineString/, "route line must be rendered from geographic coordinates");
assert.match(screen, /function TaxiCarMarker/, "tracking screen must render a custom vehicle marker");
assert.match(screen, /function NearbyProviderGlyph/, "search map must render anonymous nearby provider markers");
assert.match(screen, /modelType === "worker"/, "service requests must use the anonymous 3D technician marker");
assert.match(screen, /modelType === "kia_cargo"/, "cargo providers must use the 3D Kia cargo marker");
assert.match(screen, /modelType === "kia_passenger"/, "passenger providers must use the 3D Iraqi Kia passenger marker");
assert.match(screen, /accessibilityLabel="مزوّد متاح مجهول الهوية"/, "nearby provider markers must remain anonymous before acceptance");
for (const asset of ["captain-car-3d.png", "kia-cargo-3d.png", "kia-passenger-iraqi-3d.png", "usta-technician-3d.png"]) {
  assert.ok(existsSync(new URL(`../assets/markers/${asset}`, import.meta.url)), `missing bundled 3D marker asset: ${asset}`);
}
assert.doesNotMatch(screen, /mamnoonChatGPT\/main\/public\/vehicle-icons/, "tracking must not depend on a broken legacy vehicle image host");
assert.match(screen, /driverEtaMinutes != null/, "customer tracking must display calculated ETA when available");
assert.match(screen, /Google Routes/, "customer tracking must identify Google route traffic source");
assert.match(screen, /roadRoutePoints\.length > 1/, "route line must require actual route geometry");
assert.match(screen, /setTrackingSheetExpanded\(false\);\s*setTrackingSheetCompact\(false\);\s*\}, \[request\?\.id\]\)/, "tracking sheet must only reset when the request changes");
assert.doesNotMatch(screen, /setTrackingSheetExpanded\(false\);\s*\}, \[request\?\.id,\s*request\?\.status\]/, "status refreshes must not collapse the tracking sheet");
assert.match(screen, /if \(active && !error && data\) setOtherProfile\(data\)/, "transient profile read failures must preserve the last known identity");
assert.match(screen, /if \(!vehicleError && vehicle\)\s*(?:\{\s*)?setVehicleDetails\(vehicle\);?\s*(?:\})?/, "vehicle details must be retained only after a successful public vehicle read");
assert.doesNotMatch(screen, /collapsedTrackingSheet|collapsedDriverCard|collapsedSheetRow/, "legacy replacement tracking UI must not be rendered");
assert.match(screen, /!customerSearchScreen && \(/, "the same tracking sheet content must remain mounted in both fold states");
assert.match(screen, /useColorScheme\(\)/, "customer tracking must subscribe to system theme changes");
assert.match(screen, /customMapStyle=\{isDarkTrackingTheme \?/, "customer Google map must switch to dark styling automatically");
assert.match(screen, /trackingSheetCompact \? 0\.12 : trackingSheetExpanded \? 0\.72 : 0\.3/, "customer tracking sheet must expose three snap points");
assert.match(screen, /trackingSheetHidden/, "customer tracking sheet must support map-only hidden mode");
assert.match(screen, /إظهار التفاصيل/, "customer tracking must restore the sheet from map-only mode");
assert.match(screen, /customerWalletBalance\.toLocaleString/, "accepted customer tracking must display the live wallet balance");
assert.match(screen, /trackingSheetHeight/, "folding must change only the height of the same tracking sheet");
assert.match(screen, /trackingSheetHeight/, "the same tracking sheet must support three snap points");
assert.match(screen, /trackingSheetLevelRef\.current/, "gesture transitions must read the latest snap-point state");
assert.match(screen, /RNAnimated\.spring/, "three snap points must animate with spring motion");
assert.match(screen, /inputRange: \[0\.12, 0\.3, 0\.72\]/, "tracking sheet must define compact, default and expanded snap points");
assert.match(screen, /تم القبول • مركبة ممنون • اسحب للأعلى للمزيد/, "compact state must retain the Mamnoon accepted-trip summary");
assert.match(proxy, /TRAFFIC_AWARE_OPTIMAL/, "route proxy must request traffic-aware Google Routes");
assert.match(proxy, /TRAFFIC_ON_POLYLINE/, "route proxy must request traffic-aware route geometry");

assert.match(screen, /accessibilityLabel="الملف الشخصي"/, "live tracking must expose a profile shortcut");
assert.match(screen, /router\.push\("\/home"\)/, "home shortcut must preserve the active request");
assert.match(screen, /accessibilityLabel="خيارات أمان الرحلة"/, "live tracking must expose a safety menu");
assert.match(screen, /Share\.share\(/, "safety menu must share the current trip location");
assert.match(screen, /router\.push\("\/support"\)/, "safety menu must provide a support route");

assert.match(screen, /worker_profiles/, "customer tracking must load the assigned technician profile");
assert.match(screen, /rating_avg/, "technician tracking identity must use the stored rating");
assert.match(screen, /personQuickActions[\s\S]*?router\.push\(\{ pathname: "\/request\/chat\/\[id\]"/, "tracking identity card must retain its chat action");
assert.match(screen, /paymentCompact[\s\S]*?onPress=\{payRequestWithZainCash\}/, "persistent tracking sheet must retain the existing ZainCash merchant flow");
assert.doesNotMatch(screen, /الحرف: —/, "tracking must not invent an Iraqi plate letter when it is absent from the database");
assert.doesNotMatch(screen, /المحافظة: —/, "tracking must not invent a vehicle registration governorate");

assert.match(screen, /updateGpsKalman/, "remote GPS updates must pass through the accuracy-weighted Kalman filter");
assert.match(screen, /trip_location_points/, "live tracking must consume timestamped route points with GPS accuracy");
assert.match(screen, /accuracy_m/, "Kalman measurement noise must use the reported GPS accuracy");
assert.match(screen, /snapCoordinateToRoute/, "nearby GPS fixes must be matched to the active road route");
assert.match(screen, /maxHeight: "50%"/, "tracking sheet must match the reference half-screen proportion");
assert.match(screen, /top: 210, zIndex: 30/, "recenter control must not overlap the safety button");
assert.match(screen, /gap: 56/, "home and safety buttons must use the reference vertical spacing");

assert.match(screen, /trackingSheetHeight/, "tracking sheet must fold without swapping to a legacy card");
assert.match(gpsFilter, /measurementVarianceLatitude/, "Kalman filter must weight latitude by GPS measurement accuracy");
assert.match(gpsFilter, /measurementVarianceLongitude/, "Kalman filter must weight longitude by GPS measurement accuracy");
assert.match(gpsFilter, /processNoiseMetersSquared/, "Kalman filter must account for vehicle motion between fixes");
assert.match(gpsFilter, /maximumDistanceMeters/, "road snapping must reject fixes too far from the route");

assert.match(screen, /vehicleDetails\.vehicle_make,\s*vehicleDetails\.vehicle_model,\s*vehicleDetails\.vehicle_color/, "customer tracking must title the card with the actual vehicle identity");
assert.match(screen, /request\.services\?\.name_ar \|\| "خدمة ميدانية"/, "customer technician tracking must title the card with the requested service");
assert.match(screen, /الرصيد غير كافٍ/, "customer tracking must compare the actual wallet balance with the payable fare");
assert.match(screen, /isCustomer \? otherLocation \?\? myLocation : myLocation \?\? otherLocation/, "safety sharing must use the tracked provider for customers and the provider device for providers");
assert.match(screen, /تم الدفع عبر زين كاش/, "customer tracking must show ZainCash payment status");
assert.match(screen, /تم الدفع من المحفظة/, "customer tracking must show wallet payment status");
assert.match(screen, /الدفع نقداً/, "customer tracking must show cash payment status");
assert.match(screen, /captain-car-3d\.png/, "taxi tracking must use the bundled 3D captain car");
assert.match(screen, /kia-cargo-3d\.png/, "cargo tracking must use the bundled 3D Kia cargo marker");
assert.match(screen, /kia-passenger-iraqi-3d\.png/, "passenger Kia tracking must use the bundled Iraqi 3D marker");
assert.match(screen, /usta-technician-3d\.png/, "field-service tracking must use the bundled 3D technician marker");
assert.match(screen, /vehicle_category === "large"/, "large-vehicle marker selection must use the real request category");
assert.doesNotMatch(screen, /ستوتة|stutah/i, "live tracking must not expose a stutah vehicle category");

assert.match(screen, /unreadMessageCount/, "live tracking chat action must display unread message count");
assert.match(screen, /read_at/, "tracking screen must refresh unread counts when messages are marked read");
assert.match(chatScreen, /update\(\{ read_at: readAt \}\)/, "opening the chat must mark incoming messages read under receiver RLS");
assert.match(screen, /payment_transactions/, "customer tracking must inspect the user's own ZainCash payment transaction");
assert.match(screen, /zainCashPaymentPending/, "customer tracking must prevent duplicate pending ZainCash payment attempts");
assert.match(screen, /request\.payment_method === "zaincash"/, "tracking must show ZainCash only when that payment method is recorded on the request");

console.log("Live tracking map regression checks passed.");

assert.match(screen, /transparent=\{false\} animationType="slide"/, "trip options must open as a full-screen page like the reference");
assert.match(screen, /tripOptionsDraftRoundTrip/, "round-trip selection must remain a draft until confirmation");
assert.match(screen, /tripOptionsDraftStopMinutes/, "stop duration must remain a draft until confirmation");
assert.match(screen, /setTripOptionsDraftRoundTrip\(\(value\) => !value\)/, "round-trip switch must toggle without submitting immediately");
assert.match(screen, /setTripOptionsDraftStopMinutes\(\(value\) => value === minutes \? null : minutes\)/, "stop selection must be staged without submitting immediately");
assert.match(screen, /accessibilityLabel="إنهاء خيارات الرحلة"/, "options screen must provide a close/back action");
assert.match(screen, /تأكيد/, "options screen must provide a separate confirmation action");
assert.match(screen, /إنهاء/, "options screen must provide a discard/finish action");
assert.match(screen, /extra_minutes: tripOptionsDraftStopMinutes \?\? 0/, "confirmation must submit the selected stop duration");
assert.match(screen, /request\.vehicle_category === "large" \? "خيارات التحميل والتوقف"/, "large transport providers must have stop options");

assert.doesNotMatch(screen, /الحرف: —|المحافظة: —/, "tracking must never invent Iraqi plate letter or governorate metadata");
assert.match(screen, /vehicleDetails\?\.vehicle_plate\?\.trim\(\) \|\| "غير مسجلة"/, "tracking plate must use the real stored plate value or an honest missing-data label");

assert.match(screen, /tripOptionsDraftWorkHours/, "Usta work-hour extension must be staged before confirmation");
assert.match(screen, /extra_work_hours: tripOptionsDraftWorkHours \?\? 0/, "Usta work-hour extension must be submitted only through confirmation");
assert.match(screen, /خيارات العمل الميداني/, "Usta must use the full-screen field-work options page");
assert.match(screen, /إضافة موقع عمل إضافي/, "Usta options must provide an additional work-site action");

assert.match(screen, /kia-cargo-3d\.png/, "large cargo category must use its real 3D vehicle artwork");
assert.match(screen, /kia-passenger-iraqi-3d\.png/, "Kia passenger category must use its real 3D vehicle artwork");
assert.match(screen, /usta-technician-3d\.png/, "Usta category must use its real 3D technician artwork");
assert.match(screen, /captain-car-3d\.png/, "taxi category must use its real 3D vehicle artwork");

assert.match(screen, /تغيير الوجهة/, "trip options must provide a destination change action");
assert.match(screen, /الوجهة الثانية/, "taxi trip options must provide a second destination action");
assert.match(screen, /إضافة نقطة تحميل أو تنزيل/, "large transport trip options must provide a loading/unloading point action");

assert.match(screen, /title === "نقطة انطلاق الزبون" \? "الانطلاق"/, "pickup marker must show the reference start label");
assert.match(screen, /dotColor = kind === "provider" \? "#087653" : "#F28C28"/, "customer pickup marker must use the orange pin from the reference");
assert.match(screen, /backgroundColor: "#FFFFFF".*borderRadius: 13/, "pickup label must render as a rounded white bubble");
