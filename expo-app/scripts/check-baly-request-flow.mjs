import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const customer = read("../app/request/new.tsx");
const providerModal = read("../src/components/incoming-request-modal.tsx");
const requestDetails = read("../app/request/[id].tsx");

assert.ok(customer.includes("async function confirmPickupStep()"), "customer must confirm pickup before booking");
assert.ok(customer.includes("async function confirmDestinationStep()"), "taxi customer must confirm destination before booking");
assert.ok(customer.includes("async function submit("), "customer booking must use the guarded submit flow");
assert.ok(customer.includes('router.replace({ pathname: "/request/[id]", params: { id: requestId } })'), "successful booking must open the live request/search screen");
assert.ok(customer.includes("mamnoon-confirm-pickup"), "pickup confirmation must remain directly testable");
assert.ok(customer.includes("mamnoon-calculate-fare"), "destination/fare confirmation must remain directly testable");

assert.ok(providerModal.includes("pickup_lat") && providerModal.includes("pickup_lng") && providerModal.includes("dest_lat") && providerModal.includes("dest_lng"), "provider offer must load both endpoint coordinates");
assert.ok(providerModal.includes("<MapView"), "provider offer must include a map preview");
assert.ok(providerModal.includes("<Marker coordinate={pickupCoordinate}"), "provider preview must mark pickup");
assert.ok(providerModal.includes("destinationCoordinate && <Marker"), "provider preview must mark destination when present");
assert.ok(providerModal.includes("remainingSeconds"), "provider offer must retain the countdown");
assert.ok(providerModal.includes("accept_service_request"), "provider must accept through the authoritative RPC");
assert.ok(providerModal.includes('router.push({ pathname: "/request/[id]"'), "acceptance must open the active request/tracking screen");
assert.ok(providerModal.includes("\\u0642\\u0628\\u0648\\u0644"), "captain acceptance must have a role-specific action label");
assert.ok(providerModal.includes("submit_large_vehicle_offer"), "Naql large-vehicle offers must remain a price-bid flow");

assert.ok(requestDetails.includes('openTaxiNavigation("google")'), "accepted provider flow must expose Google navigation");
assert.ok(requestDetails.includes("markProviderArrived"), "accepted provider flow must expose arrival confirmation");
assert.ok(requestDetails.includes("loadChat()"), "accepted request must refresh the in-app conversation");
console.log("Baly-style request submission and provider acceptance flow checks passed.");
