import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const requestScreen = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
const lensComponent = readFileSync(new URL("../src/components/search-refractive-lens.tsx", import.meta.url), "utf8");
const imageModule = readFileSync(new URL("../assets/treasure-map-image.ts", import.meta.url), "utf8");

const componentStart = requestScreen.indexOf("function SearchingMapArtwork()");
const componentEnd = requestScreen.indexOf("\ntype Coordinates", componentStart);
assert.notEqual(componentStart, -1, "SearchingMapArtwork must exist");
assert.ok(componentEnd > componentStart, "SearchingMapArtwork must have a complete component boundary");

const artwork = requestScreen.slice(componentStart, componentEnd);
assert.ok(artwork.includes('source={{ uri: TREASURE_MAP_IMAGE }}'), "base map must use the bundled image");
assert.ok(artwork.includes("<RefractiveMagnifier width={windowWidth} height={238} progress={sweep} />"), "the search artwork must render the GPU refractive lens");
assert.ok(artwork.includes("source={{ uri: SEARCH_LENS_IMAGE }}"), "the gold lens frame must remain layered above the glass");
assert.ok(artwork.includes("withRepeat("), "magnifier must keep its continuous sweep animation");
assert.doesNotMatch(artwork, /revealMapStyle|Animated\.Image|fogDrift|SvgEllipse|ضباب|دخان|opacity=\{0\.94\}/, "the old duplicated-image lens and fog overlay must not return");

assert.ok(lensComponent.includes("Skia.RuntimeEffect.Make("), "lens distortion must be computed by a Skia runtime shader");
assert.ok(lensComponent.includes("Skia.Data.fromBase64("), "the bundled WebP map must be decoded directly from its base64 payload");
assert.ok(lensComponent.includes("Skia.Image.MakeImageFromEncoded("), "Skia must decode the bundled map without relying on data-URI network loading");
assert.ok(lensComponent.includes("uniform shader map"), "the shader must sample the actual treasure-map image");
assert.ok(lensComponent.includes("lensCenter + delta / zoom"), "the shader must magnify around the moving lens center");
assert.ok(lensComponent.includes("samplePoint += direction * refraction"), "the shader must refract image coordinates radially");
assert.ok(lensComponent.includes("redSample.r, greenSample.g, blueSample.b"), "the glass must apply wavelength dispersion");
assert.ok(lensComponent.includes("<Circle cx={centerX} cy={centerY} r={LENS_RADIUS}>"), "the shader output must be clipped to a circular lens aperture");
assert.ok(lensComponent.includes("<ImageShader") && lensComponent.includes('fit="cover"'), "the shader must sample the same full-viewport map crop");
assert.ok(lensComponent.includes("useDerivedValue"), "lens position and shader uniforms must update on the UI animation runtime");
assert.ok(lensComponent.includes("pointerEvents=\"none\""), "the decorative lens must not intercept request-screen interaction");

assert.ok(requestScreen.includes('from "@/components/search-refractive-lens"'), "the request screen must import the dedicated refractive lens");
assert.ok(requestScreen.includes('from "react-native-maps"'), "the live geographic map must remain native Google Maps");
assert.ok(imageModule.includes("data:image/webp;base64,"), "artwork must be bundled locally as WebP data");
assert.doesNotMatch(imageModule, /googleapis\.com|google\.com\/maps|mapbox|maptiler|carto/i, "decorative artwork must not request map tiles or consume map-provider credits");

for (const match of imageModule.matchAll(/base64,([A-Za-z0-9+/=]+)"/g)) {
  assert.ok(match[1].length > 1000, "each bundled image payload must be present");
  assert.equal(match[1].length % 4, 0, "each base64 payload must be correctly padded");
}

console.log("GPU magnification, radial refraction, chromatic dispersion and clear-map regression checks passed.");
