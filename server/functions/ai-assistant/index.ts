// مساعد الذكاء الاصطناعي لأدوات الدراسة (التلخيص، الترجمة، إنشاء الأسئلة، بطاقات الحفظ).
// الترتيب (2026-12-31): Claude (ANTHROPIC_API_KEY) أولاً، ثم OpenAI (OPENAI_API_KEY)، والذكاء المحلي (AI_BASE_URL) بس إذا ماكو مفتاح أو فشل المفتاح.
// الموديل: ANTHROPIC_MODEL (الافتراضي claude-opus-5-6).
import { createClient } from "npm:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@1";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "content-type": "application/json" } });
const SYSTEM = "أنت مساعد دراسي لطلاب العراق داخل تطبيق HA Marketing. جاوب بالعربي الواضح إلا إذا الطلب يحدد لغة ثانية، واتبع التنسيق المطلوب بالطلب بالضبط.";

type Msg = { role: string; content: unknown };
const text = (c: unknown) => typeof c === "string" ? c : Array.isArray(c) ? c.map((p: any) => p?.text ?? "").join("\n") : String(c ?? "");

async function askClaude(key: string, msgs: Msg[]): Promise<string> {
  const client = new Anthropic({ apiKey: key });
  const model = Deno.env.get("ANTHROPIC_MODEL") || "claude-opus-5-6";
  const system = [SYSTEM, ...msgs.filter((m) => m.role === "system").map((m) => text(m.content))].join("\n\n");
  const messages: Anthropic.Beta.BetaMessageParam[] = msgs.filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role as "user" | "assistant", content: text(m.content) }));
  if (!messages.length || messages[0].role !== "user") messages.unshift({ role: "user", content: "." });
  // fallbacks على الرفض: بس لموديلات 5.x الكبيرة
  const fallback = /^claude-(opus|sonnet|fable)-5/.test(model);
  const res = await client.beta.messages.create({
    model, max_tokens: 16000, system, messages,
    output_config: { effort: "low" },
    ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),
  } as any) as Anthropic.Beta.BetaMessage;
  if (res.stop_reason === "refusal") throw new Error("المساعد رفض هذا الطلب، جرّب صياغة ثانية");
  return res.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("").trim();
}

// ذكاء محلي (Ollama أو أي خادم متوافق ويا OpenAI) شغّال على نفس السيرفر
async function askLocal(base: string, msgs: Msg[]): Promise<string> {
  const key = Deno.env.get("AI_API_KEY") || "";
  const r = await fetch(base.replace(/\/$/, "") + "/chat/completions", {
    method: "POST", signal: AbortSignal.timeout(Number(Deno.env.get("AI_TIMEOUT_MS") || 180000)),
    headers: { "Content-Type": "application/json", ...(key ? { Authorization: "Bearer " + key } : {}) },
    body: JSON.stringify({ model: Deno.env.get("AI_MODEL") || "llama3.1", stream: false, temperature: .3,
      messages: [{ role: "system", content: SYSTEM }, ...msgs.map((m) => ({ role: m.role === "assistant" || m.role === "system" ? m.role : "user", content: text(m.content) }))] }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || j.error || "الذكاء المحلي ما جاوب (" + r.status + ")");
  // موديلات مثل qwen3 تكتب تفكيرها بين <think>...</think>: نشيله ونخلي الجواب بس
  return String(j.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^[\s\S]*<\/think>/, "").trim();
}

async function askOpenAI(key: string, msgs: Msg[]): Promise<string> {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST", headers: { "Authorization": "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "gpt-4.1-mini", messages: [{ role: "system", content: SYSTEM }, ...msgs], temperature: .3 }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || "AI request failed");
  return j.choices?.[0]?.message?.content || "";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method === "GET") return json({ ready: !!(Deno.env.get("AI_BASE_URL") || Deno.env.get("ANTHROPIC_API_KEY") || Deno.env.get("OPENAI_API_KEY")) });
  try {
    const auth = req.headers.get("Authorization") || "";
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const u = await sb.auth.getUser();
    if (!u.data.user) return json({ error: "يجب تسجيل الدخول" }, 401);
    const body = await req.json().catch(() => ({}));
    // الصفحات تدز {message} أو {messages}
    let msgs: Msg[] = Array.isArray(body.messages) ? body.messages : [];
    if (!msgs.length && typeof body.message === "string" && body.message.trim()) msgs = [{ role: "user", content: body.message }];
    if (!msgs.length) return json({ error: "ماكو نص" }, 400);
    if (JSON.stringify(msgs).length > 400000) return json({ error: "النص طويل كلش، قسّمه لأجزاء أصغر" }, 413);
    // حد يومي لكل مستخدم (إذا الدالة موجودة)
    const lim = await sb.rpc("ha_ai_take");
    if (!lim.error && lim.data === false) return json({ error: "خلصت محاولاتك لليوم، ارجع باچر 🙏" }, 429);
    const lb = Deno.env.get("AI_BASE_URL"), ak = Deno.env.get("ANTHROPIC_API_KEY"), ok = Deno.env.get("OPENAI_API_KEY");
    if (!lb && !ak && !ok) throw new Error("مفتاح الذكاء الاصطناعي مو مضبوط بالسيرفر");
    let answer: string;
    try {
      answer = ak ? await askClaude(ak, msgs) : ok ? await askOpenAI(ok, msgs) : await askLocal(lb!, msgs);
    } catch (e) {
      // إذا Claude/OpenAI فشل (رصيد، شبكة) والذكاء المحلي موجود نجرّبه
      if ((ak || ok) && lb && !/رفض/.test(String((e as any)?.message))) answer = await askLocal(lb, msgs);
      else throw e;
    }
    return json({ answer });
  } catch (e) {
    return json({ error: String((e as any)?.message || e) }, 500);
  }
});
