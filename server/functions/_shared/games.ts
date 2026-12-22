// لودو وشطرنج أونلاين: الدالة تتأكد من الحركة بنفس قواعد اللعبة (والنرد يرميه السيرفر)،
// وبعدها تحفظها بالقاعدة عن طريق ha_ludo_server / ha_chess_server (هي اللي تمسك الغرف والدور والنقاط).
import { createClient } from "npm:@supabase/supabase-js@2";
// deno-lint-ignore no-explicit-any
const g = globalThis as any;
g.window ??= g;
await import("./engines/ludo.js");
await import("./engines/chess.js");

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const PASS = new Set(["create", "join", "state", "leave", "rematch"]);

function dice() { const x = new Uint32Array(1); do crypto.getRandomValues(x); while (x[0] >= 4294967292); return (x[0] % 6) + 1; }

export function gameHandler(game: "ludo" | "chess") {
  const rpcName = game === "ludo" ? "ha_ludo_server" : "ha_chess_server";
  return async (req: Request) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
    const auth = req.headers.get("Authorization") || "";
    if (!auth.startsWith("Bearer ")) return json({ error: "سجّل دخول أو ادخل كضيف" }, 401);
    const url = Deno.env.get("SUPABASE_URL")!;
    const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: { user } } = await caller.auth.getUser();
    if (!user) return json({ error: "انتهت جلسة الدخول" }, 401);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");
    const base = { p_uid: user.id, p_code: String(body.code || "").toUpperCase().slice(0, 8), p_name: String(body.name || "لاعب").slice(0, 24), p_eligible: body.eligible !== false };
    const call = async (a: string, extra: Record<string, unknown> = {}) => {
      const { data, error } = await admin.rpc(rpcName, { ...base, p_action: a, ...extra });
      if (error) throw new Error(error.message);
      return data;
    };
    const tick = async (code: string) => { try { await admin.from("ha_game_ticks").upsert({ id: game + ":" + code }); } catch { /* اختياري */ } };

    try {
      if (PASS.has(action)) { const r = await call(action); if (action !== "state" && r?.code) await tick(r.code); return json(r); }
      const room = await call("inspect");
      if (!room || room.status !== "playing") throw new Error("الجولة مو شغّالة");
      if (body.revision != null && Number(body.revision) !== room.revision) throw new Error("تحدّثت اللعبة، حاول مرة ثانية");

      if (game === "ludo") {
        const E = g.HALudo;
        const s = room.state;
        if (!s || s.turn !== room.me) throw new Error("مو دورك");
        let next;
        if (action === "roll") next = E.step(s, "roll", dice());
        else if (action === "move") next = E.step(s, "move", Number(body.piece));
        else throw new Error("طلب غير معروف");
        const r = await call("commit", { p_state: next, p_turn: next.turn, p_finished: next.status === "finished", p_winner: next.winner || 0, p_revision: room.revision });
        await tick(room.code);
        return json(r);
      }

      // شطرنج
      if (action !== "move") throw new Error("طلب غير معروف");
      const board = new g.Chess();
      for (const m of room.moves || []) board.move(m);
      const side = board.turn() === "w" ? 1 : 2;
      if (side !== room.me) throw new Error("مو دورك");
      const m = body.move || {};
      const mv = { from: String(m.from || ""), to: String(m.to || ""), ...(m.promotion ? { promotion: String(m.promotion).slice(0, 1) } : {}) };
      try { board.move(mv); } catch { throw new Error("حركة غير مسموحة"); }
      const over = board.isGameOver();
      const winner = board.isCheckmate() ? side : 0;
      const r = await call("commit", { p_move: mv, p_turn: board.turn() === "w" ? 1 : 2, p_finished: over, p_winner: winner, p_revision: room.revision });
      await tick(room.code);
      return json(r);
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  };
}
