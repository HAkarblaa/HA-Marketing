// تحويل ملفات الأوفيس (Word و Excel و PowerPoint و نص) إلى PDF عن طريق حاوية office (Gotenberg + LibreOffice).
// الطلب: POST multipart/form-data فيه files (ملف واحد). الرد: ملف PDF.
// بس للمسجلين، وحد 40 تحويل باليوم لكل شخص، وحجم لحد 20MB.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Expose-Headers": "content-disposition",
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "content-type": "application/json" } });
const OFFICE = Deno.env.get("OFFICE_URL") || "http://office:3000";
const OK_EXT = /\.(docx?|odt|rtf|txt|xlsx?|ods|csv|pptx?|odp)$/i;
const used = new Map<string, { day: string; n: number }>();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method === "GET") {
    try { const r = await fetch(OFFICE + "/health", { signal: AbortSignal.timeout(4000) }); return json({ ready: r.ok }); }
    catch { return json({ ready: false }); }
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") || "" } } });
  const u = await sb.auth.getUser();
  if (!u.data.user) return json({ error: "سجّل دخول حتى تحوّل الملفات" }, 401);
  const day = new Date().toISOString().slice(0, 10), k = u.data.user.id;
  const c = used.get(k); const n = c && c.day === day ? c.n : 0;
  if (n >= 40) return json({ error: "وصلت حد 40 تحويل اليوم، ارجع باچر 🙏" }, 429);

  let form: FormData;
  try { form = await req.formData(); } catch { return json({ error: "الملف ما وصل" }, 400); }
  const f = form.get("files");
  if (!(f instanceof File)) return json({ error: "ماكو ملف" }, 400);
  if (f.size > 20 * 1024 * 1024) return json({ error: "الملف أكبر من 20MB" }, 413);
  if (!OK_EXT.test(f.name)) return json({ error: "هاي الصيغة ما تتحول. المسموح: Word و Excel و PowerPoint و نص" }, 415);

  const out = new FormData();
  out.append("files", f, f.name.replace(/[^\p{L}\p{N}._ -]/gu, "_"));
  let r: Response;
  try { r = await fetch(OFFICE + "/forms/libreoffice/convert", { method: "POST", body: out, signal: AbortSignal.timeout(120000) }); }
  catch { return json({ error: "خدمة التحويل مو شغّالة هسه، جرّب بعدين" }, 503); }
  if (!r.ok) return json({ error: "ما كدرت أحوّل هذا الملف (" + r.status + ")" }, 422);
  used.set(k, { day, n: n + 1 });
  const name = f.name.replace(/\.[^.]+$/, "") + ".pdf";
  return new Response(r.body, { headers: { ...cors, "content-type": "application/pdf", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
});
