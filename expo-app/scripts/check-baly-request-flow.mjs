import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getProviderOfferFloor,
  normalizeProviderOfferAmount,
  stepProviderOfferAmount,
} from "../src/lib/provider-offer-pricing.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const customer = read("../app/request/new.tsx");
const providerModal = read("../src/components/incoming-request-modal.tsx");
const requestDetails = read("../app/request/[id].tsx");

const appVariant = read("../src/lib/app-variant.ts");
assert.ok(appVariant.includes('"customer"') && appVariant.includes('"driver"') && appVariant.includes('"large_driver"') && appVariant.includes('"worker"'), "all four native app variants must remain represented");
assert.ok(providerModal.includes("submit_large_vehicle_offer"), "Naql must submit large-vehicle bids");
assert.ok(providerModal.includes("accept_large_vehicle_request"), "Naql must be able to accept the customer budget directly");
assert.ok(providerModal.includes("قبول ميزانية الزبون مباشرة"), "Naql incoming offer must expose direct acceptance and counteroffer choices");
assert.ok(providerModal.includes("customerBudget != null && Number(customerBudget) > 0"), "Naql direct acceptance must require an explicit customer budget");
assert.ok(requestDetails.includes("request.customer_price != null && Number(request.customer_price) > 0"), "Naql details must not treat an estimate as an accepted customer budget");
assert.ok(providerModal.includes("submit_worker_service_offer"), "Usta negotiable requests must submit worker bids");
assert.ok(providerModal.includes("isNegotiableWorker"), "Usta must receive a bid form for negotiable service requests");
assert.ok(providerModal.includes("getProviderOfferFloor"), "incoming provider offers must start from the customer budget");
assert.ok(requestDetails.includes("normalizeProviderOfferAmount"), "Naql request details must validate the same provider bid contract");
assert.ok(requestDetails.includes("stepProviderOfferAmount"), "Naql must support 5,000 IQD increase and decrease steps");
assert.ok(requestDetails.includes('request?.provider_role === activeRole'), "provider actions must stay isolated to the active Captain, Naql or Usta role");
assert.ok(requestDetails.includes("async function markProviderArrived()") && requestDetails.includes("mark_service_request_arrived"), "every provider role must confirm arrival before starting");
assert.ok(requestDetails.includes('request.status !== "accepted"') && requestDetails.includes('_status: "in_progress"'), "all provider roles must use the same accepted-to-in-progress transition");
assert.ok(requestDetails.includes("async function submitCashSettlement()") && requestDetails.includes("complete_service_request_with_cash"), "all provider roles must complete through the authoritative settlement RPC");
assert.ok(requestDetails.includes("pay_service_request_from_customer_wallet") && requestDetails.includes("payRequestWithZainCash"), "customer payment must remain available after provider completion/acceptance");
assert.ok(requestDetails.includes("async function submitCancellation()") && requestDetails.includes("cancel_service_request"), "cancellation must use the same guarded request lifecycle");
assert.ok(requestDetails.includes("async function submitRating()") && requestDetails.includes('from("ratings").insert'), "customer and provider rating must remain part of the terminal flow");
assert.equal(getProviderOfferFloor(60000), 60000, "provider offer must start at the customer budget");
assert.equal(getProviderOfferFloor(62000), 65000, "minimum must round customer budget up to the next 5,000");
assert.equal(getProviderOfferFloor(null), 15000, "15,000 IQD is the minimum when no customer budget is set");
assert.equal(normalizeProviderOfferAmount("٦٥٠٠٠", 60000), 65000, "Arabic-Indic digits must be accepted");
assert.equal(normalizeProviderOfferAmount(55000, 60000), null, "offers below the customer budget must be rejected");
assert.equal(normalizeProviderOfferAmount(62500, 60000), null, "offers outside 5,000 IQD steps must be rejected");
assert.equal(normalizeProviderOfferAmount(500000, 60000), 500000, "500,000 IQD is the maximum valid offer");
assert.equal(normalizeProviderOfferAmount(505000, 60000), null, "offers above 500,000 IQD must be rejected");
assert.equal(stepProviderOfferAmount(60000, -1, 60000), 60000, "decrease must not go below the customer budget");
assert.equal(stepProviderOfferAmount(60000, 1, 60000), 65000, "increase must use 5,000 IQD steps");
assert.equal(stepProviderOfferAmount(500000, 1, 60000), 500000, "increase must stop at 500,000 IQD");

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
console.log("PASS Baly-style request submission and provider acceptance flow");
console.log("PASS Usta/Naql customer-budget bids, 5,000 IQD steps, and 500,000 IQD ceiling");
console.log("PASS four native app variants share the guarded lifecycle without changing customer home");


// Chat, call-ready request lifecycle, and payment safety contracts.
const chatScreen = read("../app/request/chat/[id].tsx");
assert.ok(chatScreen.includes('.from("messages")') && chatScreen.includes(".insert({"), "chat must persist messages through the messages table");
assert.ok(chatScreen.includes("chat_id: chatId") && chatScreen.includes("sender_id: user.id") && chatScreen.includes("content,"), "chat inserts must bind the authenticated sender and active chat");
assert.ok(chatScreen.includes(".update({ read_at: readAt })"), "chat must update only the receiver read timestamp");
assert.ok(chatScreen.includes('.neq("sender_id", user.id)'), "chat must never mark the current user's own messages as read");
assert.ok(chatScreen.includes('table: "messages"') && chatScreen.includes('filter: `chat_id=eq.${chatId}`'), "chat must subscribe only to messages in the active conversation");
assert.ok(chatScreen.includes('["completed", "cancelled"].includes(request.status)'), "closed requests must not remain writable chat sessions");
assert.ok(requestDetails.includes('functions.invoke("zaincash-create-payment"'), "ZainCash checkout must use the server-side payment function");
assert.ok(requestDetails.includes('data.redirectUrl.startsWith("https://")'), "ZainCash checkout must reject non-HTTPS redirect URLs");
assert.ok(requestDetails.includes('rpc("pay_service_request_from_customer_wallet"'), "wallet payment must use the authoritative database RPC");
console.log("PASS private chat send/read/realtime and secure ZainCash/wallet payment contracts");
