import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const requestScreen = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
const imageModule = readFileSync(new URL("../assets/treasure-map-image.ts", import.meta.url), "utf8");

const componentStart = requestScreen.indexOf("function SearchingMapArtwork()");
const componentEnd = requestScreen.indexOf("\ntype Coordinates", componentStart);
assert.notEqual(componentStart, -1, "SearchingMapArtwork must exist");
assert.ok(componentEnd > componentStart, "SearchingMapArtwork must have a complete component boundary");

const component = requestScreen.slice(componentStart, componentEnd);
assert.ok(component.includes("source={{ uri: TREASURE_MAP_IMAGE }}"), "base map must use the bundled image");
assert.ok(component.includes("borderRadius: 42") && component.includes('overflow: "hidden"'), "magnifier aperture must clip to a circle");
assert.ok(component.includes("const zoom = 2.25"), "lens must magnify the underlying map");
assert.ok(component.includes("translateX: -x * (zoom - 1)"), "magnified map must track horizontal lens position");
assert.ok(component.includes("translateY: -y * (zoom - 1)"), "magnified map must track vertical lens position");
assert.ok(component.includes("const fogDrift = useSharedValue(0)"), "fog must have its own animated motion state");
assert.ok(component.includes("fogDriftStyle"), "fog opacity and horizontal drift must animate");
assert.ok(component.includes("Soft moving mist sits above the map"), "fog must be layered over the map");
assert.ok(component.includes("rgba(232,239,239,0.70)"), "fog must use soft translucent mist gradients");
assert.ok(component.indexOf("Soft moving mist sits above the map") < component.indexOf("lensPositionStyle,", component.indexOf("Soft moving mist sits above the map")), "moving fog must be rendered before the clear lens aperture");
assert.ok(component.includes("const zoom = 2.6"), "lens must provide a stronger real map magnification");
assert.ok(component.includes("withRepeat("), "magnifier must keep its continuous sweep animation");
assert.ok(component.includes("source={{ uri: SEARCH_LENS_IMAGE }}"), "separate lens frame must remain layered above the reveal");

assert.ok(requestScreen.includes('import { TREASURE_MAP_IMAGE, SEARCH_LENS_IMAGE } from "../../assets/treasure-map-image"'), "request screen must import both map and lens artwork");
assert.ok(imageModule.includes("data:image/webp;base64,"), "artwork must be bundled locally as WebP data");
assert.doesNotMatch(imageModule, /googleapis\.com|google\.com\/maps|mapbox|maptiler|carto/i, "decorative artwork must not request map tiles or consume map-provider credits");

for (const match of imageModule.matchAll(/base64,([A-Za-z0-9+/=]+)"/g)) {
  assert.ok(match[1].length > 1000, "each bundled image payload must be present");
  assert.equal(match[1].length % 4, 0, "each base64 payload must be correctly padded");
}

console.log("Clear treasure map and live magnifier reveal checks passed.");
