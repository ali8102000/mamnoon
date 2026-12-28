import CanvasKitInit from "canvaskit-wasm";
import { readFileSync } from "node:fs";

const component = readFileSync("src/components/search-refractive-lens.tsx", "utf8");
const imageModule = readFileSync("assets/treasure-map-image.ts", "utf8");
const shaderMatch = component.match(/Skia\.RuntimeEffect\.Make\(\x60([\s\S]*?)\x60\);/);
const imageMatch = imageModule.match(/TREASURE_MAP_IMAGE = "data:image\/webp;base64,([^"]+)"/);

if (!shaderMatch) throw new Error("Could not locate the production lens shader source");
if (!imageMatch) throw new Error("Could not locate the bundled treasure-map WebP data");

const canvasKit = await CanvasKitInit();
const effect = canvasKit.RuntimeEffect.Make(shaderMatch[1]);
if (!effect) throw new Error("SkSL compilation failed for the production refractive lens shader");

const imageBytes = Uint8Array.from(Buffer.from(imageMatch[1], "base64"));
const mapImage = canvasKit.MakeImageFromEncoded(imageBytes);
if (!mapImage || mapImage.width() <= 0 || mapImage.height() <= 0) {
  throw new Error("CanvasKit could not decode the bundled treasure-map WebP image");
}

console.log("Production refractive lens shader compiled and bundled WebP map decoded successfully.");
