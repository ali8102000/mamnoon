import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
assert.ok(source.includes("useSafeAreaInsets"), "request screen must import the safe-area hook");
assert.ok(source.includes("const insets = useSafeAreaInsets();"), "request screen must read device insets");
assert.ok(source.includes("bottomOffset={Math.max(insets.bottom, 12)}"), "search and tracking overlays must clear Android navigation area");
assert.ok(source.includes("(acceptedMapMode || searchingMapMode) && { paddingBottom: Math.max(insets.bottom, 18) + 18 }"), "request detail scroll content must clear the bottom safe area while map mode is active");
assert.ok(source.includes("bottom: Math.max(insets.bottom, 18) + 12") && source.includes("إظهار التفاصيل"), "map-only restore control must respect bottom safe area");
assert.ok(source.includes("trackingSheetHeight") && source.includes("RNAnimated.spring") && source.includes("inputRange: [0.12, 0.3, 0.72]"), "accepted tracking sheet must keep three spring-animated snap points");
console.log("Customer request safe-area regression checks passed.");
