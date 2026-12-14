import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.0";
import { getSupabasePublishableKey, getSupabaseSecretKey, createSupabaseFetch } from "../_shared/api-keys.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const required = (name: string) => {
  const value = Deno.env.get(name);
  if (!value) throw new Error("missing_" + name);
  return value;
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const url = required("SUPABASE_URL");
    const anon = getSupabasePublishableKey();
    const service = getSupabaseSecretKey();
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!token) return json({ error: "unauthorized" }, 401);

    const caller = createClient(url, anon, {
      global: { fetch: createSupabaseFetch(anon), headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: auth, error: authError } = await caller.auth.getUser(token);
    if (authError || !auth.user) return json({ error: "unauthorized" }, 401);
    const admin = createClient(url, service, { global: { fetch: createSupabaseFetch(service) }, auth: { persistSession: false, autoRefreshToken: false } });
    const body = await req.json().catch(() => null);
    if (!body || typeof body.action !== "string") return json({ error: "invalid_request" }, 400);

    if (body.action === "statuses") {
      // RLS limits this page to the caller's own friends; all status data is fetched in batches.
      const limit = Number.isInteger(body.limit) ? Math.max(1, Math.min(20, body.limit)) : 20;
      const offset = Number.isInteger(body.offset) ? Math.max(0, body.offset) : 0;
      const { data: friendRows, count, error } = await caller.from("friends")
        .select("friend_id", { count: "exact" })
        .eq("user_id", auth.user.id)
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);
      if (error) return json({ error: "friends_load_failed" }, 500);
      const friendIds = [...new Set((friendRows ?? []).map((row: any) => row.friend_id).filter(Boolean))];
      if (!friendIds.length) return json({ friends: [], total: count ?? 0, hasMore: false, offset, limit });
      const [profiles, drivers, workers, activeJobs] = await Promise.all([
        admin.from("profiles").select("id,full_name,avatar_url").in("id", friendIds),
        admin.from("driver_profiles").select("user_id,available").in("user_id", friendIds),
        admin.from("worker_profiles").select("user_id,available").in("user_id", friendIds),
        admin.from("service_requests").select("provider_id")
          .in("provider_id", friendIds).in("status", ["accepted", "in_progress"]),
      ]);
      if (profiles.error || drivers.error || workers.error || activeJobs.error) {
        return json({ error: "friend_status_batch_load_failed" }, 500);
      }
      const profilesById = new Map((profiles.data ?? []).map((row: any) => [row.id, row]));
      const driverAvailability = new Map<string, boolean>((drivers.data ?? []).map((row: any) => [row.user_id, row.available === true]));
      const workerAvailability = new Map<string, boolean>((workers.data ?? []).map((row: any) => [row.user_id, row.available === true]));
      const activeJobIds = new Set((activeJobs.data ?? []).map((row: any) => row.provider_id));
      const rows = friendIds.map((friendId) => {
        const profile: any = profilesById.get(friendId);
        const isDriver = driverAvailability.has(friendId);
        const isWorker = workerAvailability.has(friendId);
        const available = isDriver ? driverAvailability.get(friendId) === true : workerAvailability.get(friendId) === true;
        const status = !profile ? "inactive"
          : !isDriver && !isWorker ? "not_provider"
          : !available ? "inactive"
          : activeJobIds.has(friendId) ? "on_job"
          : "available";
        return {
          friend_id: friendId,
          status,
          full_name: profile?.full_name ?? null,
          avatar_url: profile?.avatar_url ?? null,
        };
      });
      return json({ friends: rows, total: count ?? 0, hasMore: offset + friendIds.length < (count ?? 0), offset, limit });
    }

    if (body.action === "search_by_phone") {
      if (typeof body.phone !== "string" || body.phone.trim().length < 1 || body.phone.length > 50) {
        return json({ error: "invalid_phone" }, 400);
      }
      const { data: rows, error } = await caller.rpc("search_profiles_for_friend", { _phone: body.phone });
      if (error) return json({ error: "profile_search_failed" }, 500);
      return json({ profiles: (rows ?? []).map((row: any) => ({ ...row, avatar_url: null })) });
    }
    return json({ error: "unknown_action" }, 400);
  } catch (error) {
    const message = String(error);
    if (message.includes("missing_")) return json({ error: "server_configuration_incomplete" }, 503);
    return json({ error: "internal_error" }, 500);
  }
});
