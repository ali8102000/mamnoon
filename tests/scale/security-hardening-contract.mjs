import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

const requestGuard = read('supabase/migrations/20261227223002_20261227222730_guard_customer_request_initial_state.sql');
assert.ok(requestGuard.includes('request_customer_must_match_auth_user'), 'customer_id must match the authenticated customer');
assert.ok(requestGuard.includes('NEW.provider_id := NULL'), 'client-created requests must not assign a provider');
assert.ok(requestGuard.includes("NEW.status := 'pending'"), 'client-created requests must enter dispatch as pending');
assert.ok(requestGuard.includes('NEW.commission := 0'), 'client cannot inject a commission value');
assert.ok(requestGuard.includes('NEW.urgency_multiplier := 1'), 'paid urgency must be activated only by trusted pricing RPCs');

const authGuard = read('supabase/migrations/20261227223012_20261227222810_auth_profile_trigger_fail_closed.sql');
assert.ok(!authGuard.includes('EXCEPTION WHEN OTHERS'), 'Auth profile creation must fail closed');
assert.ok(authGuard.includes('profile_phone_already_registered'), 'duplicate phone identities must be rejected');
assert.ok(authGuard.includes('profile_phone_invalid'), 'invalid phone identities must be rejected');
assert.ok(authGuard.includes("INSERT INTO public.user_roles (user_id, role)"), 'new Auth users must receive a customer role');

const verificationGuard = read('supabase/migrations/20261227223110_20261227222900_guard_provider_verification_owner_write.sql');
assert.ok(verificationGuard.includes('verification_owner_must_match_auth_user'), 'providers cannot write another user verification');
assert.ok(verificationGuard.includes('verification_status_requires_admin_review'), 'providers cannot self-approve or self-reject');
assert.ok(verificationGuard.includes("public.admin_has_permission('providers.verify'"), 'delegated verification reviewers must use scoped permission');
assert.ok(verificationGuard.includes('vehicle_video_path_must_belong_to_provider'), 'vehicle video paths must belong to the provider');
assert.ok(verificationGuard.includes('vehicle_video_upload_missing_or_invalid'), 'vehicle video uploads must be verified in storage');

const duplicateGuardFix = read('supabase/migrations/20261227222937_20261227222610_remove_duplicate_taxi_no_show_guard.sql');
assert.ok(duplicateGuardFix.includes('DROP TRIGGER IF EXISTS trg_guard_no_cancel_after_taxi_acceptance'), 'duplicate taxi no-show trigger must be removed');
assert.ok(duplicateGuardFix.includes("tgname = 'guard_no_cancel_after_taxi_acceptance'"), 'canonical taxi no-show guard must remain');

console.log('PASS customer request integrity guard');
console.log('PASS fail-closed Auth profile creation');
console.log('PASS provider verification owner/admin separation');
console.log('PASS single canonical taxi no-show guard');
