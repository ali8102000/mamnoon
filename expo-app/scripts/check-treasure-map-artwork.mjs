import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const requestScreen = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
const imageModule = readFileSync(new URL("../assets/treasure-map-image.ts", import.meta.url), "utf8");

const componentStart = requestScreen.indexOf("function SearchingMapArtwork()");
const componentEnd = requestScreen.indexOf("\\ntype Coordinates", componentStart);
assert.notEqual(componentStart, -1, "SearchingMapArtwork must exist");
assert.ok(componentEnd > componentStart, "SearchingMapArtwork must have a complete component boundary");

const component = requestScreen.slice(componentStart, componentEnd);
assert.match(component, /source=\\{\\{ uri: TREASURE_MAP_IMAGE \\}\\}/, "the same bundled map image must be used for the base and magnified reveal");
assert.match(component, /overflow: "hidden"/, "magnifier aperture must clip the map to a circular lens");
assert.match(component, /borderRadius: 42/, "magnifier aperture must be circular");
assert.match(component, /const zoom = 2\\.25/, "magnifier must magnify the underlying map instead of showing a separate static picture");
assert.match(component, /translateX: -x \\* \\(zoom - 1\\)/, "magnified image must track the lens horizontal position");
assert.match(component, /translateY: -y \\* \\(zoom - 1\\)/, "magnified image must track the lens vertical position");
assert.match(component, /SvgEllipse/, "fog must have soft volumetric cloud-like contours");
assert.match(component, /opacity=\\{0\\.94\\}/, "fog must remain dense outside the lens");
assert.match(component, /fogDrift/, "fog must drift independently from the lens");
assert.match(component, /withRepeat\\(/, "both fog and lens motion must loop continuously");
assert.match(component, /source=\\{\\{ uri: SEARCH_LENS_IMAGE \\}\\}/, "the independent lens frame must remain layered above the reveal");

assert.match(requestScreen, /import \\{ TREASURE_MAP_IMAGE, SEARCH_LENS_IMAGE \\} from "\.\.\\/\.\.\\/assets\\/treasure-map-image"/, "request screen must import both map and lens artwork");
assert.match(imageModule, /data:image\\/webp;base64,/, "artwork must be bundled locally as WebP data");
assert.doesNotMatch(imageModule, /googleapis\\.com|google\\.com\\/maps|mapbox|maptiler|carto/i, "decorative artwork must not request map tiles or consume map-provider credits");

for (const match of imageModule.matchAll(/base64,([A-Za-z0-9+/=]+)"/g)) {
  assert.ok(match[1].length > 1000, "each bundled image payload must be present");
  assert.equal(match[1].length % 4, 0, "each base64 payload must be correctly padded");
}

console.log("Treasure map fog and live magnifier reveal checks passed.");
