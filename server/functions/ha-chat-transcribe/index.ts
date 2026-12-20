// يحوّل رسالة صوتية بالمحادثة إلى نص (OpenAI). بس أعضاء المحادثة يكدرون يطلبونه، والنتيجة تنحفظ بالرسالة.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "content-type": "application/json; charset=utf-8" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const key = Deno.env.get("OPENAI_API_KEY") || "";
  if (!key) return json({ error: "stt_not_configured" }, 503);
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return json({ error: "login required" }, 401);
  const url = Deno.env.get("SUPABASE_URL")!;
  const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: { user } } = await caller.auth.getUser();
  if (!user || user.is_anonymous) return json({ error: "login required" }, 401);

  const body = await req.json().catch(() => ({}));
  const id = Number(body.message_id);
  if (!Number.isInteger(id) || id <= 0) return json({ error: "message_id required" }, 400);
  // يقرا الرسالة بصلاحية المستخدم نفسه (RLS): إذا مو عضو ما يلكاها
  const { data: m } = await caller.from("ha_chat_messages").select("id,kind,meta,deleted_at").eq("id", id).maybeSingle();
  if (!m || m.deleted_at || m.kind !== "voice") return json({ error: "not_found" }, 404);
  if (m.meta?.stt) return json({ text: m.meta.stt });

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: file, error } = await admin.storage.from("ha-chat").download(m.meta?.path);
  if (error || !file) return json({ error: "file_missing" }, 404);
  if (file.size > 20 * 1024 * 1024) return json({ error: "too_large" }, 413);

  const form = new FormData();
  const ext = String(m.meta?.path || "").split(".").pop() || "webm";
  form.append("file", new File([file], "voice." + ext, { type: file.type || "audio/webm" }));
  form.append("model", Deno.env.get("OPENAI_STT_MODEL") || "whisper-1");
  form.append("language", "ar");
  const r = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: "Bearer " + key }, body: form });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || typeof j.text !== "string") return json({ error: "stt_failed" }, 502);
  const text = j.text.trim().slice(0, 4000);
  await admin.from("ha_chat_messages").update({ meta: { ...m.meta, stt: text } }).eq("id", id);
  return json({ text });
});
