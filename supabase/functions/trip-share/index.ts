import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function getSecretKey(): string {
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.default === "string" && parsed.default.trim()) return parsed.default.trim();
    } catch { /* legacy fallback */ }
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();
  if (!legacy) throw new Error("missing_supabase_secret_key");
  return legacy;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return toHex(new Uint8Array(digest));
}

function sharePage(): Response {
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow">
<title>مشاركة رحلة ممنون</title>
<style>
:root{color-scheme:light;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#f4f7fa;color:#14212b}
body{margin:0;padding:24px 16px}.wrap{max-width:560px;margin:8vh auto;background:#fff;border-radius:22px;padding:24px;box-shadow:0 12px 40px #13283b12}
h1{font-size:23px;margin:0 0 8px}.muted{color:#667784;font-size:14px}.status{display:inline-block;background:#e8f5ee;color:#137547;border-radius:20px;padding:7px 12px;margin:16px 0}
.item{border-top:1px solid #e9eef2;padding:14px 0}.label{font-size:12px;color:#758390}.value{font-size:16px;margin-top:5px}
button,a{display:block;text-align:center;border:0;border-radius:13px;padding:14px;margin-top:12px;background:#087eaa;color:#fff;text-decoration:none;font:inherit;font-weight:700}
button.secondary{background:#edf4f7;color:#17465b;width:100%}.error{color:#a33434;background:#fff1f1;padding:14px;border-radius:12px}
</style></head><body><main class="wrap"><h1>مشاركة رحلة ممنون</h1><p class="muted">تحديث مباشر لموقع الرحلة. لا تظهر أرقام الهواتف أو بيانات الحساب.</p>
<div id="content"><p class="muted">جارٍ تحميل موقع الرحلة…</p></div>
<button id="refresh" class="secondary" type="button">تحديث الموقع</button></main>
<script>
const root=document.getElementById("content");
const token=location.hash.startsWith("#token=")?decodeURIComponent(location.hash.slice(7)):"";
history.replaceState(null,"",location.pathname);
let timer=null;
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
async function load(){
 if(!token){root.innerHTML='<p class="error">رابط المشاركة غير صالح.</p>';return;}
 try{
  const response=await fetch(location.origin+"/functions/v1/trip-share",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"view",token})});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||"share_link_unavailable");
  const loc=data.provider_location;
  const status=data.status==="accepted"?"تم قبول الرحلة":"الرحلة قيد التنفيذ";
  root.innerHTML='<span class="status">'+status+'</span>'+
   '<div class="item"><div class="label">نقطة الانطلاق</div><div class="value">'+esc(data.pickup_label||"غير محدد")+'</div></div>'+
   '<div class="item"><div class="label">الوجهة</div><div class="value">'+esc(data.destination_label||"غير محددة")+'</div></div>'+
   '<div class="item"><div class="label">موقع الكابتن</div><div class="value">'+(loc?'آخر تحديث: '+esc(new Date(loc.updated_at).toLocaleTimeString("ar-IQ")):'بانتظار أول تحديث للموقع')+'</div></div>'+
   (loc?'<a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps?q='+encodeURIComponent(loc.latitude+','+loc.longitude)+'">فتح موقع الكابتن على الخريطة</a>':'');
  if(data.status==="completed"||data.status==="cancelled"){clearInterval(timer);root.innerHTML='<p class="error">انتهت الرحلة أو أُلغيت. لم يعد رابط المشاركة فعالاً.</p>';}
 }catch(e){clearInterval(timer);root.innerHTML='<p class="error">انتهت صلاحية الرابط أو ألغاه صاحب الرحلة.</p>';}
}
document.getElementById("refresh").addEventListener("click",load);
load();timer=setInterval(load,10000);
</script></body></html>`;
  return new Response(html, {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method === "GET") return sharePage();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const secretKey = getSecretKey();
  if (!url) return json({ error: "service_unavailable" }, 503);

  const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "invalid_json" }, 400); }

  if (body?.action === "view") {
    if (typeof body.token !== "string" || body.token.length < 40 || body.token.length > 128) {
      return json({ error: "share_link_unavailable" }, 404);
    }
    const { data, error } = await admin.rpc("read_trip_share_snapshot", { p_token_hash: await hashToken(body.token) });
    if (error) {
      const limited = error.message?.includes("share_rate_limited");
      return json({ error: limited ? "share_rate_limited" : "share_link_unavailable" }, limited ? 429 : 404);
    }
    return json(data);
  }

  const authorization = req.headers.get("Authorization") ?? "";
  const accessToken = authorization.replace(/^Bearer\s+/i, "");
  if (!accessToken || accessToken === authorization) return json({ error: "unauthorized" }, 401);
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!anonKey) return json({ error: "service_unavailable" }, 503);
  const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: authError } = await authClient.auth.getUser(accessToken);
  if (authError || !userData.user) return json({ error: "unauthorized" }, 401);
  const userId = userData.user.id;

  if (body?.action === "create") {
    if (typeof body.request_id !== "string") return json({ error: "invalid_request" }, 400);
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const token = toBase64Url(bytes);
    const tokenHash = await hashToken(token);
    const expiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
    const { error } = await admin.rpc("create_trip_share_link", {
      p_request_id: body.request_id,
      p_created_by: userId,
      p_token_hash: tokenHash,
      p_expires_at: expiresAt,
    });
    if (error) return json({ error: "trip_share_not_allowed" }, 403);
    return json({ share_url: `${url}/functions/v1/trip-share#token=${token}`, expires_at: expiresAt });
  }

  if (body?.action === "revoke") {
    if (typeof body.request_id !== "string") return json({ error: "invalid_request" }, 400);
    const { data, error } = await admin.rpc("revoke_trip_share_link", {
      p_request_id: body.request_id,
      p_user_id: userId,
    });
    if (error) return json({ error: "trip_share_not_allowed" }, 403);
    return json({ revoked: Boolean(data) });
  }

  return json({ error: "unsupported_action" }, 400);
});
