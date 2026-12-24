import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const screen = readFileSync(new URL("../app/request/new.tsx", import.meta.url), "utf8");
const taxiBranchEnd = screen.indexOf('if (type === "service" && !serviceDetailsStep)');
const taxiBranch = screen.slice(screen.indexOf('if (isTaxi) {'), taxiBranchEnd);
const serviceBranch = screen.slice(taxiBranchEnd);

assert.ok(taxiBranch.includes("<MapView"), "taxi Google Map must remain mounted normally");
assert.ok(!taxiBranch.includes("SERVICE_MAP_DIAGNOSTIC_DISABLED"), "diagnostic flag must not affect taxi maps");
assert.match(screen, /const SERVICE_MAP_DIAGNOSTIC_DISABLED = true/, "diagnostic branch must disable native service maps unconditionally");
assert.match(serviceBranch, /GOOGLE_MAPS_CONFIGURED && !SERVICE_MAP_DIAGNOSTIC_DISABLED/, "service map container must skip native map mounting in diagnostic builds");
assert.match(serviceBranch, /GOOGLE_MAPS_CONFIGURED && !SERVICE_MAP_DIAGNOSTIC_DISABLED \? \(/, "expanded service map modal must also skip native map mounting");
assert.ok((serviceBranch.match(/<MapView/g) ?? []).length === 2, "only the compact and expanded service maps should remain in the service UI source");
assert.match(screen, /setPickupCoords\(coords\)/, "GPS-selected pickup coordinates must remain stored independently of native map mounting");
assert.match(screen, /setPickup\(address\)/, "GPS reverse-geocoded pickup text must remain available");
assert.match(serviceBranch, /onPress=\{locateMe\}/, "service request must retain the manual locate-me action");
assert.match(serviceBranch, /onPress=\{\(\) => setServiceMapExpanded\(true\)\}/, "map expand control remains available for comparison");

console.log("Service-map crash isolation regression checks passed.");
