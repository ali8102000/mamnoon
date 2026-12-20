import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const requestScreen = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
const imageModule = readFileSync(new URL("../assets/treasure-map-image.ts", import.meta.url), "utf8");

const componentStart = requestScreen.indexOf("function SearchingMapArtwork()");
const componentEnd = requestScreen.indexOf("\ntype Coordinates", componentStart);
assert.notEqual(componentStart, -1, "SearchingMapArtwork must exist");
assert.ok(componentEnd > componentStart, "SearchingMapArtwork must have a complete component boundary");

const component = requestScreen.slice(componentStart, componentEnd);
assert.match(component, /source=\{\{ uri: TREASURE_MAP_IMAGE \}\}/, "search artwork must render the bundled static image");
assert.match(component, /resizeMode="contain"/, "static artwork must preserve its aspect ratio");
assert.doesNotMatch(component, /<Svg|<Animated|useSharedValue|withRepeat|withTiming/, "static artwork must not render SVG artwork or run animation loops");

assert.match(requestScreen, /import \\{ TREASURE_MAP_IMAGE \\} from "\.\.\\/\.\.\\/assets\\/treasure-map-image"/, "request screen must import the bundled artwork");
assert.match(imageModule, /data:image\/webp;base64,/, "artwork must be bundled locally as WebP data");
assert.doesNotMatch(imageModule, /googleapis\.com|google\.com\/maps|mapbox|maptiler|carto/i, "static artwork must not request map tiles or consume map-provider credits");

const encoded = imageModule.match(/base64,([A-Za-z0-9+/=]+)"/)?.[1];
assert.ok(encoded && encoded.length > 1000, "bundled image payload must be present");
assert.equal(encoded.length % 4, 0, "base64 payload must be correctly padded");

console.log("Treasure map artwork checks passed.");
