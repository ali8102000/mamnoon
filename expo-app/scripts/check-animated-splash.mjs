import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

const root = process.cwd();
const component = readFileSync(join(root, "src/components/animated-mamnoon-splash.tsx"), "utf8");
const entry = readFileSync(join(root, "app/index.tsx"), "utf8");
const appConfig = JSON.parse(readFileSync(join(root, "app.json"), "utf8"));

assert.match(component, /const LETTER_STROKES = \[/);
assert.match(component, /width: 258/);
assert.match(component, /duration: 285/);
assert.match(component, /Animated\.delay\(stroke\.pause\)/);
assert.match(component, /toValue: 232,[\s\S]*duration: 780/);
assert.match(component, /penRotation/);
assert.match(component, /translateX: penOffset/);
assert.match(component, /fontFamily: "Tajawal_900Black"/);
assert.match(component, /accessibilityLabel="ممنون"/);
assert.match(component, /backgroundColor: "#0800FF"/);
assert.match(component, /nibGlow/);
assert.doesNotMatch(component, /Animated\.Image|logoSource|brandLatin|MAMNOON/);
assert.match(entry, /<AnimatedMamnoonSplash\s*\/>/);
assert.doesNotMatch(entry, /mamnoonLogo|logoSource/);
assert.equal(appConfig.expo.splash.image, undefined);
assert.equal(appConfig.expo.splash.backgroundColor.toLowerCase(), "#0800ff");
assert.match(entry, /STARTUP_MIN_DURATION_MS/);
assert.doesNotMatch(entry, /app\/home\.tsx/);
console.log("Pen-led handwritten Arabic Mamnoon splash regression checks passed.");
