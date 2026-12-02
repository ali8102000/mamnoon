import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    if (!url || !serviceKey || !anonKey) return json({ error: "server_configuration_incomplete" }, 503);

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return json({ error: "invalid_request" }, 400);

    // A honeypot field blocks unsophisticated automated submissions.
    if (typeof body.website === "string" && body.website.trim()) return json({ ok: true });

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 254) : "";
    const phone = typeof body.phone === "string" ? body.phone.trim().slice(0, 32) : "";
    const accountName = typeof body.account_name === "string" ? body.account_name.trim().slice(0, 120) : "";
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : "";
    const source = body.source === "app" ? "app" : "web";

    if (!email && !phone) return json({ error: "contact_required" }, 400);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "invalid_email" }, 400);
    if (phone && phone.replace(/\D/g, "").length < 7) return json({ error: "invalid_phone" }, 400);

    let userId: string | null = null;
    const authorization = req.headers.get("Authorization") ?? "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (token) {
      const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data, error } = await authClient.auth.getUser(token);
      if (error || !data.user) return json({ error: "invalid_session" }, 401);
      userId = data.user.id;
      // The authenticated account's email is authoritative when available.
      if (data.user.email) {
        const submitted = email || data.user.email.toLowerCase();
        if (submitted !== data.user.email.toLowerCase()) return json({ error: "email_mismatch" }, 400);
      }
    }

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    // Avoid duplicate open requests from the same authenticated account.
    if (userId) {
      const { data: existing } = await admin.from("account_deletion_requests")
        .select("id").eq("user_id", userId)
        .in("status", ["pending_verification", "under_review"]).limit(1).maybeSingle();
      if (existing) return json({ ok: true, already_pending: true });
    }

    const { error } = await admin.from("account_deletion_requests").insert({
      user_id: userId,
      contact_email: email || null,
      contact_phone: phone || null,
      account_name: accountName || null,
      request_note: note || null,
      source,
      status: "pending_verification",
    });
    if (error) return json({ error: "request_submission_failed" }, 500);
    return json({ ok: true, message: "request_received" }, 201);
  } catch {
    return json({ error: "internal_error" }, 500);
  }
});
