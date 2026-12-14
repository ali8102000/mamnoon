import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.0";
import { getSupabasePublishableKey, getSupabaseSecretKey, createSupabaseFetch } from "../_shared/api-keys.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);

let diagnosticStage = "request_start";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const publishable = getSupabasePublishableKey();
    const secret = getSupabaseSecretKey();
    if (!url || !secret) return json({ error: "server_configuration_incomplete" }, 503);
    const header = req.headers.get("Authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return json({ error: "unauthorized" }, 401);

    const caller = createClient(url, publishable, {
      global: { fetch: createSupabaseFetch(publishable), headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    diagnosticStage = "auth_validation";
    const { data: auth, error: authError } = await caller.auth.getUser(token);
    if (authError || !auth.user) return json({ error: "unauthorized" }, 401);
    diagnosticStage = "permission_check";
    const { data: isAdmin } = await caller.rpc("has_admin_access", { p_user_id: auth.user.id });
    const { data: isSuperAdmin } = await caller.rpc("is_super_admin", { p_user_id: auth.user.id });
    const { data: canAdjust } = await caller.rpc("admin_has_permission", {
      p_permission_key: "finance.wallet.adjust", p_scope_type: "global", p_scope_governorate: null,
    });
    if (isAdmin !== true && canAdjust !== true && isSuperAdmin !== true) return json({ error: "forbidden" }, 403);

    const admin = createClient(url, secret, {
      global: { fetch: createSupabaseFetch(secret) },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const body = await req.json().catch(() => null);
    if (!body || typeof body.action !== "string") return json({ error: "invalid_request" }, 400);

    if (body.action === "search_users") {
      const rawQuery = typeof body.query === "string" ? body.query.trim().slice(0, 100) : "";
      if (rawQuery.length < 2) return json({ error: "query_too_short" }, 400);

      // Search names/emails independently from phone variants. This avoids
      // PostgREST OR-filter parsing issues and supports Iraqi phone formats.
      const normalizedDigits = rawQuery.replace(/[٠-٩۰-۹]/g, (digit: string) => {
        const code = digit.charCodeAt(0);
        return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
      }).replace(/\D/g, "");
      const phoneCandidates = new Set<string>();
      if (normalizedDigits) {
        phoneCandidates.add(normalizedDigits);
        if (normalizedDigits.startsWith("00")) phoneCandidates.add(normalizedDigits.slice(2));
        if (normalizedDigits.startsWith("964")) {
          phoneCandidates.add("+" + normalizedDigits);
          phoneCandidates.add("0" + normalizedDigits.slice(3));
          phoneCandidates.add(normalizedDigits.slice(3));
        } else if (normalizedDigits.startsWith("0")) {
          phoneCandidates.add("964" + normalizedDigits.slice(1));
          phoneCandidates.add("+964" + normalizedDigits.slice(1));
          phoneCandidates.add(normalizedDigits.slice(1));
        } else if (normalizedDigits.startsWith("7")) {
          phoneCandidates.add("0" + normalizedDigits);
          phoneCandidates.add("964" + normalizedDigits);
          phoneCandidates.add("+964" + normalizedDigits);
        }
      }

      const safeText = rawQuery.replace(/[,%()]/g, " ").replace(/[*]/g, "").trim();
      const [nameResult, emailResult, phoneResult] = await Promise.all([
        admin.from("profiles").select("id,full_name,phone,email,governorate_key,created_at")
          .ilike("full_name", "%" + safeText + "%").order("created_at", { ascending: false }).limit(20),
        admin.from("profiles").select("id,full_name,phone,email,governorate_key,created_at")
          .ilike("email", "%" + safeText + "%").order("created_at", { ascending: false }).limit(40),
        phoneCandidates.size
          ? admin.from("profiles").select("id,full_name,phone,email,governorate_key,created_at")
              .or([...phoneCandidates].map((phone) => "phone.ilike.%" + phone.replace(/[,%()]/g, "") + "%").join(","))
              .order("created_at", { ascending: false }).limit(40)
          : Promise.resolve({ data: [], error: null }),
      ]);
      const failedSearch = [nameResult, emailResult, phoneResult].find((result: any) => result.error);
      if (failedSearch?.error) {
        console.error("[admin-rights] user search failed", failedSearch.error.message);
        return json({ error: "user_search_failed" }, 500);
      }
      const profileMap = new Map<string, any>();
      for (const profile of [...(nameResult.data ?? []), ...(emailResult.data ?? []), ...(phoneResult.data ?? [])]) {
        profileMap.set(profile.id, profile);
      }
      const profiles = [...profileMap.values()]
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .slice(0, 40);
      const ids = profiles.map((profile: any) => profile.id);
      const [rolesResult, partnersResult, walletsResult] = await Promise.all([
        ids.length ? admin.from("user_roles").select("user_id,role").in("user_id", ids) : Promise.resolve({ data: [], error: null }),
        ids.length ? admin.from("partner_business_profiles").select("user_id,partner_type,business_vertical,business_name").in("user_id", ids) : Promise.resolve({ data: [], error: null }),
        ids.length ? admin.from("account_wallets").select("user_id,balance_iqd").in("user_id", ids) : Promise.resolve({ data: [], error: null }),
      ]);
      const enrichmentError = [rolesResult, partnersResult, walletsResult].find((result: any) => result.error);
      if (enrichmentError?.error) {
        console.error("[admin-rights] user search enrichment failed", enrichmentError.error.message);
        return json({ error: "user_search_details_failed" }, 500);
      }
      const rolesMap = new Map<string, string[]>();
      for (const role of rolesResult.data ?? []) rolesMap.set(role.user_id, [...(rolesMap.get(role.user_id) ?? []), String(role.role)]);
      const partnerMap = new Map((partnersResult.data ?? []).map((partner: any) => [partner.user_id, partner]));
      const walletMap = new Map((walletsResult.data ?? []).map((wallet: any) => [wallet.user_id, Number(wallet.balance_iqd)]));
      return json({ users: profiles.map((profile: any) => ({
        ...profile, roles: rolesMap.get(profile.id) ?? [], partner: partnerMap.get(profile.id) ?? null,
        balance_iqd: walletMap.get(profile.id) ?? 0,
      })) });
    }

    if (body.action === "wallet_adjust") {
      if (!uuid(body.user_id) || !Number.isSafeInteger(body.amount_iqd) || body.amount_iqd <= 0 ||
          !["credit","debit"].includes(body.type) || typeof body.note !== "string" ||
          body.note.trim().length < 2 || body.note.length > 500 ||
          typeof body.idempotency_key !== "string" || body.idempotency_key.length < 8 || body.idempotency_key.length > 200) {
        return json({ error: "invalid_wallet_adjustment" }, 400);
      }
      const { data, error } = await caller.rpc("admin_adjust_account_wallet", {
        p_user_id: body.user_id, p_amount_iqd: body.amount_iqd, p_type: body.type,
        p_note: body.note.trim(), p_idempotency_key: body.idempotency_key,
      });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true, result: data });
    }

    if (body.action === "save_override") {
      if (isSuperAdmin !== true) return json({ error: "super_admin_required" }, 403);
      if (!uuid(body.user_id) || typeof body.charge_percent !== "number" ||
          !Number.isFinite(body.charge_percent) || body.charge_percent < 0 || body.charge_percent > 100 ||
          typeof body.reason !== "string" || body.reason.trim().length < 2 || body.reason.length > 500 ||
          (body.starts_at != null && (typeof body.starts_at !== "string" || !Number.isFinite(Date.parse(body.starts_at)))) ||
          (body.ends_at != null && (typeof body.ends_at !== "string" || !Number.isFinite(Date.parse(body.ends_at))))) {
        return json({ error: "invalid_user_override" }, 400);
      }
      const { data, error } = await caller.rpc("admin_set_user_fee_override", {
        p_user_id: body.user_id, p_charge_percent: body.charge_percent,
        p_starts_at: body.starts_at ?? null, p_ends_at: body.ends_at ?? null, p_reason: body.reason.trim(),
      });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true, override_id: data });
    }

    if (body.action === "revoke_override") {
      if (isSuperAdmin !== true || !uuid(body.override_id)) return json({ error: "super_admin_required_or_invalid_id" }, 403);
      const { data, error } = await caller.rpc("admin_revoke_user_fee_override", { p_override_id: body.override_id });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: data === true });
    }

    if (body.action === "list") {
      diagnosticStage = "list_query_batch";
      if (isSuperAdmin !== true) return json({ error: "super_admin_required" }, 403);
      const kind = ["policies", "overrides", "revenue", "collections"].includes(body.kind) ? body.kind : "initial";
      const limit = Number.isInteger(body.limit) ? Math.max(1, Math.min(20, body.limit)) : 20;
      const offset = Number.isInteger(body.offset) ? Math.max(0, body.offset) : 0;
      const include = (name: string) => kind === "initial" || kind === name;
      const [policies, overrides, revenue, collections] = await Promise.all([
        include("policies")
          ? admin.from("mamnoon_commission_policies")
              .select("id,scope_type,scope_key,commission_rate_percent,commission_charge_percent,collection_event,free_trial_enabled,free_trial_days,new_users_only,is_enabled,starts_at,ends_at,created_by,updated_by,created_at,updated_at", { count: "exact" })
              .order("created_at", { ascending: false }).range(offset, offset + limit - 1)
          : Promise.resolve({ data: [], count: 0, error: null }),
        include("overrides")
          ? admin.from("mamnoon_user_fee_overrides")
              .select("id,user_id,commission_charge_percent,starts_at,ends_at,reason,created_by,created_at,revoked_at,revoked_by", { count: "exact" })
              .is("revoked_at", null).order("created_at", { ascending: false }).range(offset, offset + limit - 1)
          : Promise.resolve({ data: [], count: 0, error: null }),
        include("revenue")
          ? admin.from("mamnoon_revenue_ledger")
              .select("id,user_id,request_id,revenue_type,assessed_iqd,collected_iqd,waived_iqd,status,metadata,created_at,updated_at,waived_by", { count: "exact" })
              .order("created_at", { ascending: false }).range(offset, offset + limit - 1)
          : Promise.resolve({ data: [], count: 0, error: null }),
        include("collections")
          ? admin.from("mamnoon_revenue_collections")
              .select("id,revenue_ledger_id,payment_id,amount_iqd,provider_reference,created_at", { count: "exact" })
              .order("created_at", { ascending: false }).range(offset, offset + limit - 1)
          : Promise.resolve({ data: [], count: 0, error: null }),
      ]);
      if (policies.error || overrides.error || revenue.error || collections.error) {
        console.error("admin-rights list query failed", { policies: policies.error?.message ?? null, overrides: overrides.error?.message ?? null, revenue: revenue.error?.message ?? null, collections: collections.error?.message ?? null });
        return json({ error: "rights_data_load_failed" }, 500);
      }
      const overrideRows = overrides.data ?? [];
      const revenueRows = revenue.data ?? [];
      const collectionRows = collections.data ?? [];
      const ids = [...new Set(overrideRows.map((r:any)=>r.user_id).concat(revenueRows.map((r:any)=>r.user_id)))];
      diagnosticStage = "list_profiles";
      const { data: profiles } = ids.length ? await admin.from("profiles").select("id,full_name,phone").in("id",ids) : { data: [] };
      const byId = new Map((profiles ?? []).map((p:any)=>[p.id,p]));
      const collectionIds = collectionRows.map((row:any)=>row.id);
      const collectionPaymentIds = [...new Set(collectionRows.map((row:any)=>row.payment_id).filter(Boolean))];
      const ledgerIds = [...new Set(collectionRows.map((row:any)=>row.revenue_ledger_id).filter(Boolean))];
      const [collectionPayments, reversals, linkedLedger, requestRows] = await Promise.all([
        collectionPaymentIds.length
          ? admin.from("payment_transactions").select("id,purpose,provider,status").in("id",collectionPaymentIds)
          : Promise.resolve({ data: [], error: null }),
        collectionIds.length
          ? admin.from("mamnoon_revenue_collection_reversals").select("id,revenue_collection_id,amount_iqd,reason,created_at").in("revenue_collection_id",collectionIds)
          : Promise.resolve({ data: [], error: null }),
        ledgerIds.length
          ? admin.from("mamnoon_revenue_ledger").select("id,metadata").in("id",ledgerIds)
          : Promise.resolve({ data: [], error: null }),
        [...new Set(revenueRows.map((row:any)=>row.request_id).filter(Boolean))].length
          ? admin.from("service_requests").select("id,request_code").in("id",[...new Set(revenueRows.map((row:any)=>row.request_id).filter(Boolean))])
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (collectionPayments.error || reversals.error || linkedLedger.error || requestRows.error) {
        return json({ error: "rights_related_data_load_failed" }, 500);
      }
      const paymentById = new Map((collectionPayments.data ?? []).map((row:any)=>[row.id,row]));
      const reversalByCollection = new Map<string, any>();
      for (const reversal of reversals.data ?? []) {
        const current = reversalByCollection.get(reversal.revenue_collection_id);
        if (!current || new Date(reversal.created_at).getTime() > new Date(current.created_at).getTime()) {
          reversalByCollection.set(reversal.revenue_collection_id, reversal);
        }
      }
      const ledgerById = new Map((linkedLedger.data ?? []).map((row:any)=>[row.id,row]));
      const requestCodeById = new Map((requestRows.data ?? []).map((row:any)=>[row.id,row.request_code]));
      let summary: any = null;
      if (kind === "initial") {
        diagnosticStage = "list_revenue_summary";
        const { data, error } = await caller.rpc("admin_get_revenue_summary");
        if (error) return json({ error: "revenue_summary_load_failed" }, 500);
        summary = data ?? {};
      }
      const policyRows = policies.data ?? [];
      const overrideResult = overrideRows.map((r:any)=>({...r,profile:byId.get(r.user_id) ?? null}));
      const revenueResult = revenueRows.map((r:any)=>({...r,profile:byId.get(r.user_id) ?? null,request_code:requestCodeById.get(r.request_id) ?? null}));
      const collectionResult = collectionRows.map((row:any) => {
        const reversal = reversalByCollection.get(row.id);
        const ledger: any = ledgerById.get(row.revenue_ledger_id);
        const payment: any = paymentById.get(row.payment_id);
        return {
          ...row,
          reversed_amount_iqd: reversal?.amount_iqd ?? 0,
          net_amount_iqd: Math.max(0, Number(row.amount_iqd ?? 0) - Number(reversal?.amount_iqd ?? 0)),
          reversal_reason: reversal?.reason ?? null,
          reversed_at: reversal?.created_at ?? null,
          refund_review_pending: ledger?.metadata?.refund_review_pending === true,
          payment_purpose: payment?.purpose ?? null,
          payment_provider: payment?.provider ?? null,
        };
      });
      return json({
        summary,
        policies: policyRows,
        overrides: overrideResult,
        revenue: revenueResult,
        collections: collectionResult,
        policiesHasMore: offset + policyRows.length < (policies.count ?? 0),
        overridesHasMore: offset + overrideResult.length < (overrides.count ?? 0),
        revenueHasMore: offset + revenueResult.length < (revenue.count ?? 0),
        collectionsHasMore: offset + collectionResult.length < (collections.count ?? 0),
        policiesTotal: policies.count ?? 0,
        overridesTotal: overrides.count ?? 0,
        revenueTotal: revenue.count ?? 0,
        collectionsTotal: collections.count ?? 0,
      });
    }

    if (body.action === "save_policy") {
      if (isSuperAdmin !== true) return json({ error: "super_admin_required" }, 403);
      const { data, error } = await caller.rpc("admin_save_commission_policy", {
        p_scope_type: body.scope_type, p_scope_key: body.scope_key ?? null,
        p_commission_rate_percent: body.commission_rate_percent,
        p_commission_charge_percent: body.commission_charge_percent,
        p_collection_event: body.collection_event,
        p_free_trial_enabled: body.free_trial_enabled === true,
        p_free_trial_days: body.free_trial_days,
        p_new_users_only: body.new_users_only === true,
        p_is_enabled: body.is_enabled === true,
        p_starts_at: body.starts_at ?? null, p_ends_at: body.ends_at ?? null,
      });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true, policy_id: data });
    }

    return json({ error: "unknown_action" }, 400);
  } catch (error) {
    console.error("admin-rights unhandled failure", { stage: diagnosticStage, message: String(error).slice(0, 300) });
    return json({ error: "internal_error", stage: diagnosticStage }, 500);
  }
});
