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
const lensComponent = readFileSync(new URL("../src/components/search-refractive-lens.tsx", import.meta.url), "utf8");
assert.ok(component.includes("<RefractiveMagnifier"), "search artwork must use the GPU refractive magnifier");
assert.ok(lensComponent.includes("Skia.RuntimeEffect.Make("), "magnifier must use a compiled Skia shader");
assert.ok(lensComponent.includes("lensCenter + delta / zoom"), "shader must sample a genuinely magnified map region");
assert.ok(lensComponent.includes("samplePoint += direction * refraction"), "shader must distort the sampled image coordinates");
assert.doesNotMatch(component, /fogDrift|SvgEllipse|ضباب|دخان|opacity=\{0\.94\}/, "search map must remain clear without a fog or smoke overlay");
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

[Shellway operation op_my6v6fvpcaf4cbc9: completed · sha256 21908e5cafbc6f84…]