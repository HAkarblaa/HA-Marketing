// إشعار التلفون للرسائل الجديدة والمكالمات الواردة.
// يستدعيه الـ trigger بقاعدة البيانات فقط (بمفتاح الخدمة). المتصفح ما يكدر يستدعيه.
import { createClient } from "npm:@supabase/supabase-js@2";
import { SignJWT, importPKCS8 } from "npm:jose@5.9.6";

const SITE = "https://hakrb.cc/HA-Marketing/";
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });

let cachedToken: { value: string; exp: number } | null = null;
async function googleAccessToken() {
  if (cachedToken && cachedToken.exp > Date.now() + 60_000) return cachedToken.value;
  const email = Deno.env.get("FIREBASE_CLIENT_EMAIL"), raw = Deno.env.get("FIREBASE_PRIVATE_KEY");
  if (!email || !raw) throw new Error("Firebase credentials are not configured");
  const key = await importPKCS8(raw.replace(/\\n/g, "\n"), "RS256");
  const now = Math.floor(Date.now() / 1000);
  const jwt = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" }).setIssuer(email).setSubject(email)
    .setAudience("https://oauth2.googleapis.com/token").setIssuedAt(now).setExpirationTime(now + 3600).sign(key);
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }) });
  const j = await r.json();
  if (!r.ok) throw new Error("Google OAuth failed");
  cachedToken = { value: j.access_token, exp: Date.now() + 3500_000 };
  return cachedToken.value;
}

function preview(kind: string, body: string | null) {
  switch (kind) {
    case "image": return "📷 صورة" + (body ? ": " + body : "");
    case "voice": return "🎤 رسالة صوتية";
    case "video": return "🎬 فيديو";
    case "file": return "📄 ملف";
    case "location": return "📍 موقع";
    case "order": return "📦 طلب";
    case "contact": return "👤 جهة اتصال";
    default: return (body || "").slice(0, 140);
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  if ((req.headers.get("authorization") || "") !== `Bearer ${service}`) return json({ error: "forbidden" }, 403);
  const project = Deno.env.get("FIREBASE_PROJECT_ID");
  if (!project) return json({ skipped: "firebase_not_configured" });
  const db = createClient(url, service, { auth: { persistSession: false } });
  const body = await req.json().catch(() => ({}));

  // إيقاف الرنين بتطبيق شخص واحد (ردّ أو رفض أو فاتت أو المتصل لغى)
  if (body.call_end && body.user_id) {
    const { data: call } = await db.from("ha_chat_calls").select("id,conversation_id,started_by,media").eq("id", body.call_end).maybeSingle();
    if (!call) return json({ skipped: "no_call" });
    const { data: p } = await db.from("profiles").select("full_name,username").eq("id", call.started_by).maybeSingle();
    const { data: tokens } = await db.from("push_tokens").select("id,token,platform").eq("user_id", body.user_id).eq("enabled", true).eq("platform", "android");
    if (!tokens?.length) return json({ sent: 0 });
    const access = await googleAccessToken();
    let sent = 0;
    for (const t of tokens) {
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, {
        method: "POST", headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
        body: JSON.stringify({ message: { token: t.token,
          data: { kind: "call_end", call_id: String(call.id), state: String(body.state || ""), media: call.media || "voice",
            recipient_user_id: String(body.user_id), caller: p?.full_name || p?.username || "",
            link: SITE + "messages.html?c=" + call.conversation_id },
          android: { priority: "HIGH", ttl: "3600s" } } }),
      });
      if (r.ok) sent++;
    }
    return json({ sent });
  }

  let conversationId: string, senderId: string, title: string, text: string, link: string, kind: string, ttl = "86400s";
  let caller = "", media = "", convTitle = "", avatar = "", convKind = "";
  if (body.message_id) {
    const { data: m } = await db.from("ha_chat_messages").select("id,conversation_id,sender_id,kind,body,meta,deleted_at").eq("id", body.message_id).maybeSingle();
    if (!m || m.deleted_at || m.kind === "system" || m.kind === "call") return json({ skipped: "not_pushable" });
    const { data: c } = await db.from("ha_chat_conversations").select("id,kind,title").eq("id", m.conversation_id).maybeSingle();
    const { data: p } = await db.from("profiles").select("full_name,username,avatar_url").eq("id", m.sender_id).maybeSingle();
    const who = p?.full_name || p?.username || "رسالة جديدة";
    avatar = /^https:\/\//.test(p?.avatar_url || "") ? p!.avatar_url : ""; convKind = c?.kind || "";
    conversationId = m.conversation_id; senderId = m.sender_id; kind = "chat"; caller = who;
    title = c?.kind === "direct" ? who : c?.kind === "support" ? "دعم HA Marketing" : (c?.title || "مجموعة");
    convTitle = title;
    text = (c?.kind === "group" ? who + ": " : "") + preview(m.kind, m.body);
    link = SITE + "messages.html?c=" + conversationId;
  } else if (body.call_id) {
    const { data: call } = await db.from("ha_chat_calls").select("id,conversation_id,started_by,media,status").eq("id", body.call_id).maybeSingle();
    if (!call || call.status !== "ringing") return json({ skipped: "not_ringing" });
    const { data: c } = await db.from("ha_chat_conversations").select("kind,title").eq("id", call.conversation_id).maybeSingle();
    const { data: p } = await db.from("profiles").select("full_name,username,avatar_url").eq("id", call.started_by).maybeSingle();
    avatar = /^https:\/\//.test(p?.avatar_url || "") ? p!.avatar_url : ""; convKind = c?.kind || "";
    conversationId = call.conversation_id; senderId = call.started_by; kind = "call"; ttl = "40s";
    caller = p?.full_name || p?.username || "مكالمة"; media = call.media || "voice";
    convTitle = c?.kind === "group" ? (c?.title || "مجموعة") : c?.kind === "support" ? "دعم HA Marketing" : "";
    title = (call.media === "video" ? "📹 مكالمة فيديو" : "📞 مكالمة صوتية") + " واردة";
    text = caller + (convTitle ? " • " + convTitle : "");
    link = SITE + "messages.html?call=" + call.id;
  } else return json({ error: "message_id or call_id required" }, 400);

  const { data: members } = await db.from("ha_chat_members").select("user_id,muted_until,is_request").eq("conversation_id", conversationId).neq("user_id", senderId);
  const now = Date.now();
  const users = (members || []).filter((m) => !m.muted_until || Date.parse(m.muted_until) < now).map((m) => m.user_id);
  const reqUsers = new Set((members || []).filter((m) => m.is_request).map((m) => m.user_id));
  if (!users.length) return json({ sent: 0 });
  const { data: tokens } = await db.from("push_tokens").select("id,token,user_id,platform").in("user_id", users.slice(0, 1000)).eq("enabled", true).limit(2000);
  if (!tokens?.length) return json({ sent: 0, reason: "no_devices" });

  const access = await googleAccessToken();
  let sent = 0; const dead: number[] = [];
  const tag = kind === "call" ? "call-" + body.call_id : "chat-" + conversationId;
  for (const t of tokens) {
    const t_title = kind === "chat" && reqUsers.has(t.user_id) ? "📩 طلب مراسلة من " + caller : title;
    const data = { title: t_title, message: text, link, kind, conversation_id: conversationId, call_id: body.call_id ? String(body.call_id) : "",
      caller, media, conv_title: convTitle, recipient_user_id: String(t.user_id), avatar, sender_id: String(senderId), conv_kind: convKind };
    // تطبيق الأندرويد: رسالة بيانات فقط حتى التطبيق نفسه يبني الإشعار (رنين بشاشة كاملة للمكالمات)
    const message = t.platform === "android"
      ? { token: t.token, data, android: { priority: "HIGH", ttl } }
      : { token: t.token,
          notification: { title, body: text }, data,
          android: { priority: "HIGH", ttl, collapse_key: conversationId, notification: { tag, sound: "default" } },
          webpush: { headers: { TTL: kind === "call" ? "40" : "86400", Urgency: "high" }, fcm_options: { link },
            notification: { title, body: text, tag, icon: SITE + "ha-logo-transparent.png", badge: SITE + "notification-icon.png",
              requireInteraction: kind === "call" } } };
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, {
      method: "POST", headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
    });
    if (r.ok) sent++;
    else if (r.status === 404 || r.status === 400) { const e = await r.text(); if (/UNREGISTERED|INVALID_ARGUMENT/.test(e)) dead.push(t.id); }
  }
  if (dead.length) await db.from("push_tokens").update({ enabled: false }).in("id", dead);
  return json({ sent });
});
