import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const mapSource = readFileSync(new URL("../src/components/mamnoon-map.tsx", import.meta.url), "utf8");
const requestScreen = readFileSync(new URL("../app/request/new.tsx", import.meta.url), "utf8");
const trackingScreen = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");

assert.ok(mapSource.includes("mapChildren: React.ReactNode"), "magnifier must accept the live map children");
assert.ok(mapSource.includes("{mapChildren}"), "lens map must render the same route and marker children");
assert.ok(mapSource.includes("mapChildren={children}"), "MapView must pass route and marker children to the lens");
assert.ok(mapSource.includes("mapRef.current?.unproject([point.x, point.y])"), "lens center must be resolved from the actual base-map viewport");
assert.ok(mapSource.includes("onRegionIsChanging={handleViewportIsChanging}"), "lens must follow live pan and zoom events");
assert.ok(mapSource.includes("setMapZoom(state.zoom)"), "base-map zoom changes must update the lens");
assert.ok(mapSource.includes("setMapCenter({ latitude: state.center[1], longitude: state.center[0] })"), "base-map center changes must update the lens");
assert.ok(mapSource.includes("enableTreasureMagnifier && <TreasurePaperOverlay />"), "treasure styling must remain limited to opted-in maps");
assert.ok(mapSource.includes("top: 76,"), "magnifier toggle must stay clear of the native compass area");

const newRequestMapCount = (requestScreen.match(/enableTreasureMagnifier/g) ?? []).length;
assert.equal(newRequestMapCount, 3, "taxi, service preview, and expanded service maps must enable the lens");
assert.ok(trackingScreen.includes('style={styles.fullScreenTrackingMap}\n            enableTreasureMagnifier'), "live tracking map must enable the lens");
assert.ok(trackingScreen.includes("visibleRoadRoute.points"), "tracking screen must provide the live road route");
assert.ok(trackingScreen.includes("<TaxiCarMarker"), "tracking screen must provide the live vehicle marker");
assert.ok(trackingScreen.includes("<LocationTargetMarker"), "tracking screen must provide the customer/provider endpoint marker");

console.log("Live treasure magnifier regression checks passed.");
