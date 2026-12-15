// يعطي المستخدم المسجّل (حتى الضيف) كلمة سر مؤقتة لخادم TURN.
// الطريقة: TURN REST API مال coturn (use-auth-secret):
//   username   = <وقت الانتهاء بالثواني>:<رقم المستخدم>
//   credential = base64( HMAC-SHA1(TURN_SECRET, username) )
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const TTL_SECONDS = 12 * 60 * 60;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

async function hmacSha1Base64(secret: string, text: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
  return btoa(String.fromCharCode(...sig));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const secret = Deno.env.get("TURN_SECRET") || "";
  const host = Deno.env.get("TURN_HOST") || "turn.hakrb.cc";
  if (!secret) return json({ error: "TURN not configured" }, 503);

  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "login required" }, 401);
  const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data, error } = await caller.auth.getUser();
  if (error || !data.user) return json({ error: "login required" }, 401);

  const expires = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  const username = `${expires}:${data.user.id}`;
  const credential = await hmacSha1Base64(secret, username);
  return json({
    expires_at: expires,
    iceServers: [
      { urls: [`stun:${host}:3478`, "stun:stun.l.google.com:19302"] },
      { urls: [`turn:${host}:3478?transport=udp`, `turn:${host}:3478?transport=tcp`], username, credential },
    ],
  });
});
