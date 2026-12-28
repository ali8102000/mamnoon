import CanvasKitInit from "canvaskit-wasm";
import { readFileSync } from "node:fs";

const component = readFileSync("src/components/search-refractive-lens.tsx", "utf8");
const match = component.match(/Skia\.RuntimeEffect\.Make\(\x60([\s\S]*?)\x60\);/);
if (!match) throw new Error("Could not locate the production lens shader source");

const canvasKit = await CanvasKitInit();
const effect = canvasKit.RuntimeEffect.Make(match[1]);
if (!effect) throw new Error("SkSL compilation failed for the production refractive lens shader");

console.log("Production refractive lens SkSL shader compiled successfully with CanvasKit.");
