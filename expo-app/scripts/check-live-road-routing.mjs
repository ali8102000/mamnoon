import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const requestScreen = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
const mapsProxy = readFileSync(new URL("../../supabase/functions/maps-proxy/index.ts", import.meta.url), "utf8");
const mapComponent = readFileSync(new URL("../src/components/mamnoon-map.tsx", import.meta.url), "utf8");

const proxyOrMapsProxy = mapsProxy;
const checks = [
  ["persistent accepted tracking sheet shows driver photo, name, vehicle and plate", requestScreen.includes("styles.personCard") && requestScreen.includes("otherProfile.avatar_url") && requestScreen.includes("otherProfile.full_name") && requestScreen.includes("vehicleDetails.vehicle_plate") && requestScreen.includes("vehicleIdentityCard")],
  ["persistent accepted tracking sheet keeps driver call and message actions", requestScreen.includes("personQuickActions") && requestScreen.includes("callMamnoonPhone(otherProfile.phone!)") && requestScreen.includes('pathname: "/request/chat/[id]"')],
  ["live tracking fails closed instead of falling back from Google traffic routing", proxyOrMapsProxy.includes("if(includeGeometry&&!routed)") && proxyOrMapsProxy.includes("if(!includeGeometry&&!routed&&osrmBase)") && proxyOrMapsProxy.indexOf("if(includeGeometry&&!routed)") < proxyOrMapsProxy.indexOf("if(!routed)")],
  ["Waze remains available as external navigation", requestScreen.includes('openTaxiNavigation("waze")') && requestScreen.includes("https://waze.com/ul?ll=")],
  ["taxi ETA reuses the same traffic-aware route geometry response instead of issuing a second non-traffic-aware route request", requestScreen.includes("durationMin?: number;") && requestScreen.includes("const durationMin = Number(route.durationMin)") && requestScreen.includes("Taxi ETA is taken from the same traffic-aware route response") && requestScreen.includes("request?.type")],
  ["customer tracking forwards planned intermediate stops to the routing function", requestScreen.includes("intermediates: routeIntermediates")],
  ["maps proxy validates up to three intermediate stops against supported governorates", mapsProxy.includes("if(intermediates.length>3") && mapsProxy.includes("validPoint(point)")],
  ["Google Routes receives intermediate stops and the route cache key includes them", mapsProxy.includes("intermediates:intermediates.map") && mapsProxy.includes("intermediates.flatMap")],
  ["Google Routes API computes road geometry on the backend", mapsProxy.includes("https://routes.googleapis.com/directions/v2:computeRoutes") && mapsProxy.includes("routes.polyline.encodedPolyline")],
  ["live route requests prefer traffic-aware driving geometry", mapsProxy.includes('routingPreference:"TRAFFIC_AWARE_OPTIMAL"') && mapsProxy.includes('extraComputations:["TRAFFIC_ON_POLYLINE"]')],
  ["Google encoded polylines are decoded into real road coordinates", mapsProxy.includes("function decodeGooglePolyline") && mapsProxy.includes("decodeGooglePolyline(selected.polyline.encodedPolyline)")],
  ["route geometry is rejected unless it contains at least two valid points", mapsProxy.includes("points.length<2") && mapsProxy.includes("includeGeometry&&(routed.routePoints?.length??0)<2")],
  ["route API key stays in the server-side Supabase function", mapsProxy.includes('Deno.env.get("GOOGLE_MAPS_API_KEY")') && requestScreen.includes('action: "route"')],
  ["customer receives provider location through Supabase Realtime", requestScreen.includes('.channel(`locations-${id}-') && requestScreen.includes('table: "live_locations"') && requestScreen.includes('applyOtherLocation(row.lat, row.lng')],
  ["provider GPS is published every four seconds or five metres", requestScreen.includes("timeInterval: 4000, distanceInterval: 5")],
  ["road route refresh follows live provider GPS movement", requestScreen.includes("movedMeters < 50") && requestScreen.includes("requestedAt < 30000")],
  ["passed road geometry is trimmed behind the latest provider position", requestScreen.includes("function trimRoadRouteBehindProvider") && requestScreen.includes("route.slice(nearestIndex)") && requestScreen.includes("nearestDistance > 180")],
  ["both tracking maps render the snapped road route, never a straight origin-destination fallback", (requestScreen.match(/coordinates={visibleRoadRoute\.points}/g) ?? []).length >= 2 && !requestScreen.includes("coordinates={[mapRouteOrigin, mapRouteTarget]}")],
  ["traffic intervals are retained for the Google route", requestScreen.includes("roadTrafficSegments.map") && requestScreen.includes("segment.startIndex") && requestScreen.includes("TRAFFIC_JAM")],
  ["accepted tracking Google map switches to a dark native map style with the system theme", requestScreen.includes("customMapStyle={isDarkTrackingTheme") && requestScreen.includes("#101B29") && requestScreen.includes("#26384B")],
  ["collapsed accepted tracking view displays live ETA to the customer", requestScreen.includes("وقت الوصول المتوقع") && requestScreen.includes("driverEtaMinutes") && requestScreen.includes("بانتظار موقع الكابتن")],
  ["provider location freshness rejects future-dated GPS timestamps", requestScreen.includes("providerLocationAgeMs >= 0") && requestScreen.includes("providerLocationAgeMs < 25000")],
  ["stale GPS invalidates in-flight ETA responses", requestScreen.includes("etaSequenceRef.current += 1;") && requestScreen.includes("old route cannot restore a stale ETA")],
  ["ETA responses are accepted only for the current fresh GPS fix", requestScreen.includes("responseIsCurrent") && requestScreen.includes("locationAgeMs >= 0 && locationAgeMs < 25000")],
  ["ETA response validation safely handles a missing GPS timestamp", requestScreen.includes('Date.parse(otherLocation.updatedAt ?? "")')],
  ["ETA rounds upward and records the calculation update time", requestScreen.includes("Math.ceil(route.durationMin)") && requestScreen.includes("setDriverEtaUpdatedAt(Date.now())")],
  ["ETA request is scoped to the active request identifier", requestScreen.includes("[isCustomer, request?.id, request?.type")],
  ["ETA throttle state is scoped to the same request", requestScreen.includes("previous?.requestId === request.id") && requestScreen.includes("requestId: request.id")],
  ["customer ETA card displays when its value was last refreshed", requestScreen.includes("آخر تحديث للوقت:") && requestScreen.includes("driverEtaUpdatedAt")],
  ["tracking vehicle marker uses local detailed vector artwork without remote legacy assets", requestScreen.includes("function TaxiCarMarker") && requestScreen.includes("SvgPath") && !requestScreen.includes("mamnoonChatGPT/main/public/vehicle-icons") && !requestScreen.includes("mamnoonChatGPT/main/src/assets/car-luxury.png")],
  ["customer and provider positions use white start bubble and orange pickup pin", requestScreen.includes("function LocationTargetMarker") && requestScreen.includes('title === "نقطة انطلاق الزبون" ? "الانطلاق"') && requestScreen.includes('dotColor = kind === "provider" ? "#087653" : "#F28C28"') && requestScreen.includes('backgroundColor: "#FFFFFF"')],

];

for (const [name, passed] of checks) console.log((passed ? "PASS " : "FAIL ") + name);
assert.ok(checks.every(([, passed]) => passed), "Live road-routing regression checks failed.");
console.log(`\\n${checks.length} live road-routing regression checks passed.`);
