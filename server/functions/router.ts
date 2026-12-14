// يشغّل كل دوال Edge Functions بنفس الحاوية. كل دالة تستدعي Deno.serve(...) مثل ما بـ Supabase،
// فنلتقط الـ handler مالها ونوجّه الطلب حسب أول جزء من المسار: /<اسم-الدالة>/...
const handlers = new Map<string, (req: Request) => Response | Promise<Response>>();
const realServe = Deno.serve;
const root = new URL('./', import.meta.url);

for await (const entry of Deno.readDir(root)) {
  if (!entry.isDirectory) continue;
  const file = new URL(`./${entry.name}/index.ts`, root);
  try { await Deno.stat(file); } catch { continue; }
  let captured: ((req: Request) => Response | Promise<Response>) | undefined;
  // deno-lint-ignore no-explicit-any
  (Deno as any).serve = (a: any, b?: any) => {
    captured = typeof a === 'function' ? a : (typeof b === 'function' ? b : a?.handler);
    return { finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {}, addr: { hostname: '0.0.0.0', port: 0 } };
  };
  try {
    await import(file.href);
    if (captured) { handlers.set(entry.name, captured); console.log(`loaded ${entry.name}`); }
    else console.error(`no Deno.serve handler in ${entry.name}`);
  } catch (e) {
    console.error(`failed to load ${entry.name}:`, e);
  }
}
// deno-lint-ignore no-explicit-any
(Deno as any).serve = realServe;

realServe({ port: 9000, hostname: '0.0.0.0' }, async (req) => {
  const url = new URL(req.url);
  const name = url.pathname.split('/')[1] || '';
  const handler = handlers.get(name);
  if (!handler) return new Response(JSON.stringify({ code: 'NOT_FOUND', message: 'Requested function was not found' }), { status: 404, headers: { 'content-type': 'application/json' } });
  try {
    return await handler(req);
  } catch (e) {
    console.error(name, e);
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: { 'content-type': 'application/json' } });
  }
});
