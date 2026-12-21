import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
assert.ok(source.includes("acceptedPlateCard"), "accepted taxi card must show a dedicated plate");
assert.ok(source.includes("vehicleDetails.vehicle_color"), "accepted taxi card must show vehicle color when available");
assert.ok(source.includes("acceptedDriverAvatar"), "accepted taxi card must show the driver's photo");
assert.ok(source.includes("callMamnoonPhone(otherProfile.phone!)"), "call action must use the app contact handler");
assert.ok(source.includes('pathname: "/request/chat/[id]"'), "message action must open the request chat");
console.log("Customer accepted-driver card regression checks passed.");
