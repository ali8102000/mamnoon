import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const migrationName = '20261224020000_provider_acceptance_concurrency_and_worker_offers.sql';
const migrationPath = path.join(root, 'supabase', 'migrations', migrationName);
const sql = fs.readFileSync(migrationPath, 'utf8');
const fn = (name) => {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}`);
  assert.notEqual(start, -1, `missing function ${name}`);
  const end = sql.indexOf('$function$;', start);
  assert.notEqual(end, -1, `unterminated function ${name}`);
  return sql.slice(start, end + '$function$;'.length);
};
const hasRequestLock = (body) => body.includes('hashtextextended(_request_id::text, 91840061)') || body.includes('hashtextextended(r.id::text, 91840061)');
const hasRoleLock = (body, role, userExpr = 'auth.uid()') => body.includes(`hashtextextended(${userExpr}::text || ':${role}', 0)`);

assert.equal((sql.match(/pg_advisory_xact_lock\(9184006[01]\)/g) ?? []).length, 0, 'global advisory locks must be removed');
assert.equal((sql.match(/SECURITY DEFINER/g) ?? []).length, (sql.match(/SET search_path = ''/g) ?? []).length, 'every SECURITY DEFINER function must pin an empty search_path');
assert.equal((sql.match(/`r`n/g) ?? []).length, 0, 'no literal PowerShell newline markers');
assert.equal((sql.match(/�|ط§ظ|ظ…ظ|طھط/g) ?? []).length, 0, 'SQL text must not contain corrupted Arabic');

const serviceAccept = fn('accept_service_request');
assert.ok(serviceAccept.includes('service_request_providers'), 'team acceptance must be preserved');
assert.ok(serviceAccept.includes('ws.service_id = r.service_id'), 'worker specialty must match the exact service');
assert.ok(serviceAccept.includes('r.level_required IS NULL OR wp.level = r.level_required'), 'worker level must match');
assert.ok(serviceAccept.includes("WHEN r.type::text = 'service' THEN 'worker'"), 'service requests must map to the worker role');
assert.ok(serviceAccept.includes("WHEN r.type::text = 'taxi' AND r.vehicle_category = 'large'::public.vehicle_category THEN 'large_driver'"), 'large taxi requests must map to the large-driver role');
assert.ok(serviceAccept.includes("WHEN r.type::text = 'taxi' THEN 'driver'"), 'regular taxi requests must map to the driver role');
assert.ok(serviceAccept.includes("auth.uid()::text || ':' || v_role"), 'provider lock must be scoped to the selected role');
assert.ok(serviceAccept.includes("r.pricing_mode::text = 'negotiable'") && serviceAccept.includes('service_requires_offer'), 'negotiable worker requests must go through customer-approved offers');
assert.ok(serviceAccept.includes('public.driver_profiles') && serviceAccept.includes('public.naqil_profiles') && serviceAccept.includes('public.worker_profiles'), 'all three provider profile tables must remain isolated');
assert.ok(hasRequestLock(serviceAccept), 'service acceptance must lock the request');
assert.ok(serviceAccept.includes('FOR UPDATE;'), 'provider profile must be locked during acceptance');

const largeAccept = fn('accept_large_vehicle_request');
assert.ok(largeAccept.includes('public.naqil_profiles'), 'large-driver acceptance must use naqil_profiles');
assert.ok(!largeAccept.includes('public.driver_profiles'), 'large-driver acceptance must not read taxi profiles');
assert.ok(largeAccept.includes("provider_role = 'large_driver'"), 'large-driver role must be persisted');
assert.ok(hasRoleLock(largeAccept, 'large_driver'), 'large-driver lock must be role-scoped');
assert.ok(hasRequestLock(largeAccept), 'large-driver acceptance must lock the request');
assert.ok(largeAccept.indexOf("':large_driver', 0)") < largeAccept.indexOf('provider_has_active_request'), 'active-request check must run after the provider lock');

const largeSubmit = fn('submit_large_vehicle_offer');
assert.ok(largeSubmit.includes('public.naqil_profiles'), 'large-driver offer submission must use naqil_profiles');
assert.ok(largeSubmit.includes('_price < 15000') && largeSubmit.includes('_price > 500000') && largeSubmit.includes('_price % 5000 <> 0'), 'large-driver bids must be 15,000–500,000 IQD in 5,000 IQD steps');
assert.ok(hasRoleLock(largeSubmit, 'large_driver'), 'large-driver offer submission must use a role lock');
assert.ok(hasRequestLock(largeSubmit), 'large-driver offer submission must use a request lock');

const workerSubmit = fn('submit_worker_service_offer');
assert.ok(workerSubmit.includes('_price < 15000') && workerSubmit.includes('_price > 500000') && workerSubmit.includes('_price % 5000 <> 0'), 'worker bids must be 15,000–500,000 IQD in 5,000 IQD steps');
assert.ok(hasRoleLock(workerSubmit, 'worker'), 'worker offer submission must use a role lock');
assert.ok(hasRequestLock(workerSubmit), 'worker offer submission must use a request lock');
assert.ok(workerSubmit.includes("provider_role='worker'"), 'worker active-request guard must be role-scoped');
if (['naql-mamnoon', 'usta-mamnoon'].includes(path.basename(root))) {
  const driverPopupPath = path.join(root, 'src', 'components', 'driver-offer-popup.tsx');
  if (fs.existsSync(driverPopupPath)) {
    const driverPopup = fs.readFileSync(driverPopupPath, 'utf8');
    assert.ok(driverPopup.includes('roundPriceToNext5000'), 'large-driver web offer must round to 5,000 IQD steps');
    assert.ok(driverPopup.includes('500000'), 'large-driver web offer must support the 500,000 IQD ceiling');
    assert.ok(!driverPopup.includes('roundPriceToNearest250'), 'legacy 250 IQD bid increments must be removed');
  }
  const providerHomePath = path.join(root, 'src', 'routes', 'home.tsx');
  if (fs.existsSync(providerHomePath)) {
    const providerHome = fs.readFileSync(providerHomePath, 'utf8');
    assert.ok(providerHome.includes('getMinimumOfferPrice'), 'provider home must show the request budget floor');
    assert.ok(providerHome.includes('price % 5000 !== 0'), 'provider home must enforce 5,000 IQD bid steps');
    if (path.basename(root) === 'usta-mamnoon') {
      assert.ok(providerHome.includes('submit_worker_service_offer'), 'Usta web home must submit worker service bids');
      assert.ok(providerHome.includes('workerOfferPrices'), 'Usta web home must expose a worker bid input');
    }
  }
}

const largeOfferAccept = fn('accept_large_vehicle_offer');
assert.ok(largeOfferAccept.includes('public.naqil_profiles'), 'customer acceptance of a large-vehicle offer must use naqil_profiles');
assert.ok(!largeOfferAccept.includes('public.driver_profiles'), 'large offer acceptance must not read taxi profiles');
assert.ok(hasRoleLock(largeOfferAccept, 'large_driver', 'o.provider_id'), 'large offer acceptance must lock the selected provider role');
assert.ok(hasRequestLock(largeOfferAccept), 'large offer acceptance must lock the request');
assert.ok(largeOfferAccept.includes("provider_role = 'large_driver'"), 'large offer acceptance must verify role isolation');

const workerOfferAccept = fn('accept_worker_service_offer');
assert.ok(workerOfferAccept.includes('public.worker_profiles'), 'worker offer acceptance must validate the worker profile');
assert.ok(workerOfferAccept.includes('ws.service_id = r.service_id'), 'worker offer acceptance must validate exact specialty');
assert.ok(workerOfferAccept.includes('service_request_providers'), 'worker offer acceptance must create the team assignment');
assert.ok(hasRoleLock(workerOfferAccept, 'worker', 'o.provider_id'), 'worker offer acceptance must lock the selected provider role');
assert.ok(hasRequestLock(workerOfferAccept), 'worker offer acceptance must lock the request');
assert.ok(workerOfferAccept.includes("provider_role = 'worker'"), 'worker offer acceptance must bind the worker role');

const workerReject = fn('reject_worker_service_offer');
assert.ok(workerReject.includes('r.customer_id <> auth.uid()'), 'only the request customer can reject a worker offer');
assert.ok(workerReject.includes("o.status <> 'pending'"), 'only pending worker offers can be rejected');
assert.ok(workerReject.includes("r.pricing_mode::text <> 'negotiable'"), 'only negotiable service requests can reject worker offers');

const webRequestPath = path.join(root, 'src', 'routes', 'request.$id.tsx');
if (path.basename(root) === 'mamnoon' && fs.existsSync(webRequestPath)) {
  const webRequest = fs.readFileSync(webRequestPath, 'utf8');
  assert.ok(webRequest.includes('serviceOffers'), 'customer web request must load worker service offers');
  assert.ok(webRequest.includes('accept_worker_service_offer'), 'customer web request must accept worker offers');
  assert.ok(webRequest.includes('reject_worker_service_offer'), 'customer web request must reject worker offers');
}
const nativeRequestPath = path.join(root, 'expo-app', 'app', 'request', '[id].tsx');
if (fs.existsSync(nativeRequestPath)) {
  const nativeRequest = fs.readFileSync(nativeRequestPath, 'utf8');
  if (nativeRequest.includes('serviceOffers')) {
    assert.ok(nativeRequest.includes('accept_worker_service_offer'), 'customer native request must accept worker offers');
    assert.ok(nativeRequest.includes('reject_worker_service_offer'), 'customer native request must reject worker offers');
  }
}

const serviceDispatch = fn('process_service_dispatch');
const taxiDispatch = fn('process_taxi_dispatch');
assert.ok(serviceDispatch.includes('FOR UPDATE OF q SKIP LOCKED'), 'service dispatch must claim queue rows independently');
assert.ok(taxiDispatch.includes('FOR UPDATE OF q SKIP LOCKED'), 'taxi dispatch must claim queue rows independently');

const migrationHash = crypto.createHash('sha256').update(sql).digest('hex');
assert.equal(migrationHash, '067c5fd57c240d1c2157c965cea72c40e2eb52a86e5cba039ae63145fe9b5fa6', 'provider concurrency migration must match the reviewed shared SQL contract');

console.log('PASS provider acceptance concurrency contract');
console.log('PASS exact worker specialty and level matching');
console.log('PASS Naql profile isolation and worker offer acceptance/rejection');
console.log('PASS role-scoped request locks and parallel dispatch queue claims');
console.log('PASS four-repository migration parity');


// Wallet-paid requests must follow the electronic settlement path in the
// customer request screen, matching the backend payment-method contract.
const walletNativeRequestPath = path.join(root, 'expo-app', 'app', 'request', '[id].tsx');
const walletNativeRequest = fs.readFileSync(walletNativeRequestPath, 'utf8');
assert.ok(
  walletNativeRequest.includes('["zaincash","customer_wallet"].includes(request.payment_method ?? "") ? ('),
  'customer-wallet requests must display the electronic settlement instructions',
);
const walletPaymentMigrationPath = path.join(root, 'supabase', 'migrations', '20261128150000_customer_wallet_payments_and_coupon_payables.sql');
const walletPaymentMigration = fs.readFileSync(walletPaymentMigrationPath, 'utf8');
assert.ok(
  walletPaymentMigration.includes("v.payment_method in ('zaincash','customer_wallet')"),
  'backend completion must classify customer-wallet payments as electronic',
);
console.log('PASS customer-wallet request completion UI and backend contract');


// Shared journey details must include verified driver/vehicle identity,
// pickup and destination, and the current location without exposing phone data.
assert.ok(walletNativeRequest.includes('details.push(`الانطلاق: ${request.pickup_text}`)'), 'journey sharing must include pickup');
assert.ok(walletNativeRequest.includes('details.push(`الوصول: ${request.dest_text}`)'), 'journey sharing must include destination');
assert.ok(walletNativeRequest.includes('vehicleDetails.vehicle_plate'), 'journey sharing must include the verified vehicle plate when available');
assert.ok(walletNativeRequest.includes('otherProfile?.full_name'), 'journey sharing must include the captain name when available');
assert.ok(walletNativeRequest.includes('https://www.google.com/maps/dir/?api=1&origin='), 'taxi journey sharing must include the route');
assert.ok(walletNativeRequest.includes('details.join("\\n")'), 'journey details must be shared as readable separate lines');
const journeyShareStart = walletNativeRequest.indexOf('مشاركة تفاصيل الرحلة');
const journeyShareEnd = walletNativeRequest.indexOf('التواصل مع الدعم', journeyShareStart);
const journeyShareBlock = walletNativeRequest.slice(journeyShareStart, journeyShareEnd);
assert.ok(journeyShareStart >= 0 && journeyShareEnd > journeyShareStart, 'journey share action must be present');
assert.ok(!journeyShareBlock.includes('otherProfile.phone'), 'journey sharing must not expose the passenger/provider phone number');
console.log('PASS safe journey sharing details contract');


// Every taxi must explicitly confirm arrival before the passenger-boarded
// transition; arrival is persisted and pushed to the customer exactly once.
const arrivalMigrationPath = path.join(root, 'supabase', 'migrations', '20261225010000_require_arrival_before_all_taxi_starts.sql');
const arrivalMigration = fs.readFileSync(arrivalMigrationPath, 'utf8');
assert.ok(arrivalMigration.includes("v.type::text IN ('taxi', 'service')"), 'taxi and service start must require arrival');
assert.ok(arrivalMigration.includes("'provider_arrived'"), 'arrival must notify the customer');
assert.ok(arrivalMigration.includes('IF v.provider_arrived_at IS NULL THEN'), 'arrival notification must be idempotent');
const commissionMigration = arrivalMigration.slice(arrivalMigration.indexOf('CREATE OR REPLACE FUNCTION public.charge_commission_on_provider_milestone()'));
assert.ok(commissionMigration.includes("NEW.type::text = 'taxi'"), 'large taxi arrival must retain its arrival commission milestone');
assert.ok(commissionMigration.includes("OLD.status::text IS DISTINCT FROM 'in_progress'"), 'normal taxi commission must be charged when the ride starts');
assert.ok(walletNativeRequest.includes('const arrivalRequired = request.type === "service" || request.type === "taxi";'), 'provider UI must require arrival for every taxi');
assert.ok(walletNativeRequest.includes('"وصلت لمكان الانطلاق"') && walletNativeRequest.includes('"وصلت لموقع التحميل"'), 'taxi and Naql arrival actions must identify their pickup points');
assert.ok(walletNativeRequest.includes('وصل الكابتن إلى نقطة الانطلاق'), 'customer tracking must show taxi pickup arrival');
assert.ok(walletNativeRequest.includes('Linking.openURL("tel:911")'), 'trip safety menu must offer Iraq emergency 911');
console.log('PASS taxi arrival-before-start lifecycle contract');


// Service-team members must retain the same arrival/start permissions as the
// team lead, while taxi commission is charged only at the correct milestone.
assert.ok(arrivalMigration.includes("public.is_service_request_provider(_request_id, auth.uid())"), 'accepted Usta team members must be authorized for arrival and start');
assert.ok(
  commissionMigration.includes("NEW.type::text = 'taxi'\n    AND COALESCE(NEW.vehicle_category::text, '') <> 'large'"),
  'only ordinary taxi rides charge commission at the in-progress milestone',
);
assert.ok(
  !commissionMigration.includes(") OR (\n    OLD.status::text IS DISTINCT FROM 'in_progress'"),
  'service and large-taxi arrival commission must not be re-triggered at ride start',
);
console.log('PASS service team lifecycle authorization and commission milestone isolation');

// Verify the customer request flow exposes the core Baly-like interactions:
// direct call, in-app chat, mutually approved route changes, and coupon pricing.
assert.ok(walletNativeRequest.includes('callMamnoonPhone(otherProfile.phone!)'), 'request screen must expose direct phone contact');
assert.ok(walletNativeRequest.includes('pathname: "/request/chat/[id]"'), 'request screen must expose in-app messaging');
assert.ok(walletNativeRequest.includes('submitTripChange("second_destination"'), 'request screen must support adding a second destination/stop');
assert.ok(walletNativeRequest.includes('respondToTripChangeProposal'), 'route changes must require the other party response');
assert.ok(walletNativeRequest.includes('finalizeApprovedTripChange'), 'approved route changes must finalize the new route and fare');
const newRequestPath = path.join(root, 'expo-app', 'app', 'request', 'new.tsx');
const newRequestSource = fs.readFileSync(newRequestPath, 'utf8');
assert.ok(newRequestSource.includes('preview_my_coupon_for_request'), 'customer must validate a coupon before creating a request');
assert.ok(newRequestSource.includes('couponPreview.payable'), 'customer must see the post-discount payable amount');
assert.ok(newRequestSource.includes('الخصم تتحمله ممنون ولا يقلل مستحقات السائق'), 'coupon subsidy must not reduce provider earnings');
assert.ok(walletNativeRequest.includes('find_nearby_provider_map_pins'), 'customer search must show anonymous nearby-provider matching pins');
assert.ok(walletNativeRequest.includes('SearchingMapArtwork'), 'customer search must show the treasure-map search artwork');
console.log('PASS contact, messaging, second destination, coupon and Baly-style search UI contract');

assert.ok(newRequestSource.includes('coupon_code: couponCode.trim().toUpperCase() || null'), 'Usta service requests must persist the validated coupon so the database applies the subsidy');
console.log('PASS coupon application on Usta service request creation');

assert.ok(!walletNativeRequest.includes('styles.personPhone}>{otherProfile.phone}'), 'request identity card must not print personal phone numbers');
console.log('PASS private phone display with direct-call action retained');

assert.ok(walletNativeRequest.includes('request.customer_payable ?? request.customer_price ?? request.price_estimate'), 'customer search must display the final amount payable');
assert.ok(walletNativeRequest.includes('خصم ممنون:'), 'customer search must disclose the applied coupon savings');
console.log('PASS customer final payable and coupon savings display');


// Taxi customer no-show is provider-authenticated, arrival-gated, contact-confirmed,
// server-timed, and excluded from provider cancellation penalties.
const taxiNoShowMigrationPath = path.join(root, 'supabase', 'migrations', '20261227222316_20261225090000_taxi_customer_no_show.sql');
const taxiNoShowMigration = fs.readFileSync(taxiNoShowMigrationPath, 'utf8');
const taxiNoShowFunctionStart = taxiNoShowMigration.indexOf('CREATE OR REPLACE FUNCTION public.report_taxi_customer_no_show');
const taxiNoShowFunctionEnd = taxiNoShowMigration.indexOf('$function$;', taxiNoShowFunctionStart);
assert.ok(taxiNoShowFunctionStart >= 0 && taxiNoShowFunctionEnd > taxiNoShowFunctionStart, 'taxi no-show RPC must be defined');
const taxiNoShowFunction = taxiNoShowMigration.slice(taxiNoShowFunctionStart, taxiNoShowFunctionEnd);
assert.ok(taxiNoShowFunction.includes('r.provider_id IS DISTINCT FROM auth.uid()'), 'only the assigned captain may report a no-show');
assert.ok(taxiNoShowFunction.includes("public.has_role(auth.uid(), 'driver')"), 'no-show must be restricted to taxi-driver role');
assert.ok(taxiNoShowFunction.includes("r.type::text <> 'taxi'"), 'no-show must be restricted to taxi requests');
assert.ok(taxiNoShowFunction.includes("r.status <> 'accepted'"), 'no-show must not cancel a started or terminal request');
assert.ok(taxiNoShowFunction.includes('r.provider_arrived_at IS NULL'), 'captain arrival must be persisted before no-show');
assert.ok(taxiNoShowFunction.includes("interval '5 minutes'"), 'server must enforce the five-minute waiting period');
assert.ok(taxiNoShowFunction.includes('COALESCE(_contact_attempted, false)'), 'captain must attest that they attempted to contact the customer');
assert.ok(taxiNoShowMigration.includes("NEW.cancellation_reason IS DISTINCT FROM 'customer_no_show'"), 'customer no-show must not incur provider cancellation penalties');
assert.ok(taxiNoShowMigration.includes('GRANT EXECUTE ON FUNCTION public.report_taxi_customer_no_show(uuid, boolean) TO authenticated'), 'no-show RPC must be available to authenticated users only');
console.log('PASS taxi customer no-show wait, authorization, contact, and penalty-exemption contract');

const noShowCustomerScreen = fs.readFileSync(path.join(root, 'expo-app', 'app', 'request', '[id].tsx'), 'utf8');
assert.ok(noShowCustomerScreen.includes('request.cancellation_reason === "customer_no_show"'), 'customer must see why the taxi was cancelled after a no-show');
assert.ok(taxiNoShowMigration.includes('mamnoon.allow_provider_taxi_no_show'), 'taxi acceptance guard must allow only the validated provider no-show path');
assert.ok(taxiNoShowMigration.includes("NEW.cancellation_reason = 'customer_no_show'"), 'cancellation guard must bind the bypass to the no-show reason');
assert.ok(taxiNoShowFunction.includes('public.payment_transactions'), 'no-show must serialize against ZainCash settlement');
assert.ok(taxiNoShowFunction.includes('ORDER BY id') && taxiNoShowFunction.includes('FOR UPDATE'), 'no-show must lock pending/paid payment rows before locking the request');
console.log('PASS customer no-show cancellation explanation');

const providerNoShowMigrationPath = path.join(root, 'supabase', 'migrations', '20261227222310_20261225020000_baly_taxi_no_show_requeue.sql');
const providerNoShowMigration = fs.readFileSync(providerNoShowMigrationPath, 'utf8');
assert.ok(providerNoShowMigration.includes('CREATE TABLE IF NOT EXISTS public.provider_no_show_reports'), 'provider no-show audit table must be defined');
assert.ok(providerNoShowMigration.includes('provider_report_taxi_customer_no_show'), 'provider no-show release RPC must be defined');
assert.ok(providerNoShowMigration.includes("interval '5 minutes'"), 'provider no-show release must use a server-enforced five-minute wait');
assert.ok(providerNoShowMigration.includes("SET status = 'searching'"), 'customer no-show must release the request back to provider search');
assert.ok(providerNoShowMigration.includes("provider_id = NULL"), 'released requests must clear the previous provider assignment');
assert.match(providerNoShowMigration, /ON public\.provider_no_show_reports\s+FOR SELECT TO authenticated/, 'no-show report reads must be scoped by RLS');
assert.ok(providerNoShowMigration.includes('REVOKE INSERT, UPDATE, DELETE ON public.provider_no_show_reports'), 'clients must not write no-show reports directly');
assert.ok(noShowCustomerScreen.includes('provider_report_taxi_customer_no_show'), 'provider request screen must call the server-side no-show release RPC');
console.log('PASS Baly-aligned provider no-show release and redispatch contract');

const expiryGuardMigrationPath = path.join(root, 'supabase', 'migrations', '20261228063004_restore_worker_offer_expiry_guard.sql');
const expiryGuardMigration = fs.readFileSync(expiryGuardMigrationPath, 'utf8');
const expiryRejectStart = expiryGuardMigration.indexOf('CREATE OR REPLACE FUNCTION public.reject_worker_service_offer');
const expiryRejectEnd = expiryGuardMigration.indexOf('$function$;', expiryRejectStart);
assert.ok(expiryRejectStart >= 0 && expiryRejectEnd > expiryRejectStart, 'worker offer expiry migration must define rejection RPC');
const expiryRejectFunction = expiryGuardMigration.slice(expiryRejectStart, expiryRejectEnd);
assert.ok(expiryRejectFunction.includes('o.expires_at <= now()'), 'expired worker offers must not be rejected');
assert.ok(expiryRejectFunction.includes('o.status <> \'pending\''), 'only pending worker offers may be rejected');
assert.ok(expiryRejectFunction.includes('r.customer_id <> auth.uid()'), 'only the request customer may reject the offer');
assert.ok(expiryGuardMigration.includes('REVOKE ALL ON FUNCTION public.reject_worker_service_offer(uuid) FROM PUBLIC, anon'), 'worker rejection RPC must remain unavailable to anon and public');
assert.ok(expiryGuardMigration.includes('GRANT EXECUTE ON FUNCTION public.reject_worker_service_offer(uuid) TO authenticated'), 'worker rejection RPC must remain available to authenticated users');
console.log('PASS expired technician offer rejection guard and RPC grants');

const reconciliationMigrationPath = path.join(root, 'supabase', 'migrations', '20261228064503_reconcile_provider_offer_and_team_lifecycle.sql');
const reconciliationMigration = fs.readFileSync(reconciliationMigrationPath, 'utf8');
const reconciliationFn = (name) => {
  const start = reconciliationMigration.indexOf(`CREATE OR REPLACE FUNCTION public.${name}`);
  assert.notEqual(start, -1, `missing reconciled function ${name}`);
  const end = reconciliationMigration.indexOf('$function$;', start);
  assert.notEqual(end, -1, `unterminated reconciled function ${name}`);
  return reconciliationMigration.slice(start, end + '$function$;'.length);
};
const reconciledServiceAccept = reconciliationFn('accept_service_request');
assert.ok(reconciledServiceAccept.includes('INSERT INTO public.service_request_providers'), 'service acceptance must persist multi-worker team assignments');
assert.ok(reconciledServiceAccept.includes('v_people_after >= v_target'), 'service acceptance must wait for requested team capacity');
assert.ok(reconciledServiceAccept.includes('hashtextextended(_request_id::text, 91840061)'), 'service acceptance must lock the request');
assert.ok(reconciledServiceAccept.includes("auth.uid()::text || ':' || v_role"), 'service acceptance must lock the selected provider role');
const reconciledLargeAccept = reconciliationFn('accept_large_vehicle_request');
assert.ok(reconciledLargeAccept.includes('hashtextextended(_request_id::text, 91840061)'), 'large vehicle acceptance must lock the request');
assert.ok(reconciledLargeAccept.includes("auth.uid()::text || ':large_driver'"), 'large vehicle acceptance must lock the large-driver role');
assert.ok(reconciledLargeAccept.includes("o.status = 'pending' AND o.expires_at > now()"), 'large vehicle acceptance must reject expired or previously rejected offers');
assert.ok(reconciledLargeAccept.includes("request_offer_expired"), 'large vehicle acceptance must return the expired-offer guard');
assert.ok(reconciledLargeAccept.includes("WHERE request_id = _request_id AND status = 'pending'"), 'large vehicle acceptance must not mutate rejected or expired historical offers');
assert.ok(reconciledServiceAccept.includes('cannot_accept_own_request'), 'providers must not accept their own customer requests');
const reconciledWorkerSubmit = reconciliationFn('submit_worker_service_offer');
assert.ok(reconciledWorkerSubmit.includes('hashtextextended(_request_id::text, 91840061)'), 'worker offer submission must lock the request');
assert.ok(reconciledWorkerSubmit.includes("auth.uid()::text || ':worker'"), 'worker offer submission must lock the worker role');
assert.ok(reconciledWorkerSubmit.includes('worker_team_capacity_insufficient'), 'worker offer submission must enforce team capacity');
const reconciledLargeSubmit = reconciliationFn('submit_large_vehicle_offer');
assert.ok(reconciledLargeSubmit.includes('hashtextextended(_request_id::text, 91840061)'), 'large vehicle offer submission must lock the request');
assert.ok(reconciledLargeSubmit.includes("auth.uid()::text || ':large_driver'"), 'large vehicle offer submission must lock the large-driver role');
for (const [signature, role] of [
  ['public.accept_service_request(uuid)', 'accept_service_request'],
  ['public.accept_large_vehicle_request(uuid)', 'accept_large_vehicle_request'],
  ['public.submit_large_vehicle_offer(uuid, integer, text)', 'submit_large_vehicle_offer'],
  ['public.submit_worker_service_offer(uuid, integer, text)', 'submit_worker_service_offer'],
]) {
  assert.ok(reconciliationMigration.includes(`REVOKE ALL ON FUNCTION ${signature} FROM PUBLIC, anon`), `${role} must not be executable by PUBLIC or anon`);
  assert.ok(reconciliationMigration.includes(`GRANT EXECUTE ON FUNCTION ${signature} TO authenticated`), `${role} must remain available to authenticated users`);
}
console.log('PASS provider request locks, role locks, and multi-worker team reconciliation');





// Naql must follow the same persisted arrival gate as taxi and Usta, while
// keeping passenger/cargo wording distinct and excluding taxi no-show penalties.
const naqlLifecycleMigrationPath = path.join(root, 'supabase', 'migrations', '20261228120000_baly_naql_arrival_lifecycle.sql');
const naqlLifecycleMigration = fs.readFileSync(naqlLifecycleMigrationPath, 'utf8');
assert.ok(naqlLifecycleMigration.includes("WHEN v.type::text = 'taxi' AND v.vehicle_category::text = 'large' THEN 'وصل الناقل'"), 'Naql arrival notification must identify the transporter');
assert.ok(naqlLifecycleMigration.includes("THEN 'وصل الناقل إلى موقع التحميل أو الانطلاق.'"), 'Naql arrival notification must describe its own pickup milestone');
assert.ok(walletNativeRequest.includes('request.vehicle_category === "large" ? (request.vehicle_type === "kia_passenger" ? "وصلت لنقطة انطلاق الركاب" : "وصلت لموقع التحميل")'), 'Naql arrival CTA must distinguish passenger and cargo pickup');
assert.ok(walletNativeRequest.includes('request.vehicle_category === "large" ? (request.vehicle_type === "kia_passenger" ? "بدأ صعود الركاب" : "بدأ التحميل")'), 'Naql start CTA must distinguish passenger boarding and cargo loading');
assert.ok(walletNativeRequest.includes('request.vehicle_category !== "large" && (\n                  noShowRemainingSeconds'), 'Naql must not show taxi passenger no-show controls');
assert.ok(walletNativeRequest.includes('request.vehicle_category === "large" ? (request.vehicle_type === "kia_passenger" ? "تأكيد الوصول" : "تأكيد التسليم")'), 'Naql completion CTA must identify arrival or cargo delivery');
const sharedArrivalGateMigration = fs.readFileSync(path.join(root, 'supabase', 'migrations', '20261225010000_require_arrival_before_all_taxi_starts.sql'), 'utf8');
assert.ok(sharedArrivalGateMigration.includes("v.type::text IN ('taxi', 'service')"), 'all taxi variants including Naql and Usta must require arrival before start');
console.log('PASS Baly-aligned Naql arrival, loading/boarding, delivery, and no-show isolation');


// The later Naql arrival migration must preserve the provider-transition guard
// while allowing regular taxi, large taxi, and service arrival confirmation.
const naqlArrivalGuardStart = naqlLifecycleMigration.indexOf('CREATE OR REPLACE FUNCTION public.mark_service_request_arrived');
const naqlArrivalGuardEnd = naqlLifecycleMigration.indexOf('$function$;', naqlArrivalGuardStart);
assert.ok(naqlArrivalGuardStart >= 0 && naqlArrivalGuardEnd > naqlArrivalGuardStart, 'Naql arrival function must exist');
const naqlArrivalGuardFn = naqlLifecycleMigration.slice(naqlArrivalGuardStart, naqlArrivalGuardEnd);
assert.ok(naqlArrivalGuardFn.includes("SET search_path = ''"), 'arrival SECURITY DEFINER function must pin an empty search_path');
assert.ok(naqlArrivalGuardFn.includes("set_config('mamnoon.allow_provider_request_transition', 'true', true)"), 'arrival RPC must pass the provider request update guard');
assert.ok(naqlArrivalGuardFn.includes("set_config('mamnoon.allow_provider_request_transition', 'false', true)"), 'arrival RPC must reset the provider request update guard');
assert.ok(naqlArrivalGuardFn.includes("v.type::text = 'taxi' THEN 'وصل الكابتن'"), 'regular taxi arrival must use the captain notification identity');
console.log('PASS Naql arrival provider-update guard and SECURITY DEFINER search_path');
