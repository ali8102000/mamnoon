import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.0";

const ALLOWED_ORIGIN = "https://ali8102000.github.io";
const corsHeaders = (origin: string | null) => ({
  ...(origin === ALLOWED_ORIGIN ? { "Access-Control-Allow-Origin": ALLOWED_ORIGIN } : {}),
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
});
const json = (body: unknown, status = 200, origin: string | null = null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });

async function hashIp(ip: string): Promise<string> {
  const bytes = new TextEncoder().encode(ip);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, origin);
  if (origin && origin !== ALLOWED_ORIGIN) return json({ error: "origin_not_allowed" }, 403, origin);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    if (!url || !serviceKey || !anonKey) return json({ error: "server_configuration_incomplete" }, 503, origin);

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "invalid_request" }, 400, origin);
    if (typeof body.website === "string" && body.website.trim()) return json({ ok: true }, 200, origin);

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 254) : "";
    const phone = typeof body.phone === "string" ? body.phone.trim().slice(0, 32) : "";
    const accountName = typeof body.account_name === "string" ? body.account_name.trim().slice(0, 120) : "";
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : "";
    const source = body.source === "app" ? "app" : "web";

    if (!email && !phone) return json({ error: "contact_required" }, 400, origin);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "invalid_email" }, 400, origin);
    if (phone && phone.replace(/\D/g, "").length < 7) return json({ error: "invalid_phone" }, 400, origin);

    let userId: string | null = null;
    const authorization = req.headers.get("Authorization") ?? "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (token) {
      const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data, error } = await authClient.auth.getUser(token);
      if (error || !data.user) return json({ error: "invalid_session" }, 401, origin);
      userId = data.user.id;
      if (data.user.email && email && email !== data.user.email.toLowerCase()) {
        return json({ error: "email_mismatch" }, 400, origin);
      }
    }

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

    const forwarded = req.headers.get("cf-connecting-ip")
      ?? req.headers.get("x-real-ip")
      ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      ?? "";
    const ipHash = forwarded ? await hashIp(forwarded) : null;

    if (ipHash) {
      const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { count, error: rateError } = await admin
        .from("account_deletion_requests")
        .select("id", { count: "exact", head: true })
        .eq("request_ip_hash", ipHash)
        .gte("created_at", since);
      if (rateError) return json({ error: "request_submission_failed" }, 500, origin);
      if ((count ?? 0) >= 3) return json({ error: "rate_limited" }, 429, origin);
    }

    if (userId) {
      const { data: existing, error: existingError } = await admin.from("account_deletion_requests")
        .select("id").eq("user_id", userId)
        .in("status", ["pending_verification", "under_review"]).limit(1).maybeSingle();
      if (existingError) return json({ error: "request_submission_failed" }, 500, origin);
      if (existing) return json({ ok: true, already_pending: true }, 200, origin);
    }

    const { error } = await admin.from("account_deletion_requests").insert({
      user_id: userId,
      contact_email: email || null,
      contact_phone: phone || null,
      account_name: accountName || null,
      request_note: note || null,
      source,
      status: "pending_verification",
      request_ip_hash: ipHash,
    });
    if (error) return json({ error: "request_submission_failed" }, 500, origin);
    return json({ ok: true, message: "request_received" }, 201, origin);
  } catch {
    return json({ error: "internal_error" }, 500, origin);
  }
});
