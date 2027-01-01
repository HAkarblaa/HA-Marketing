// «حسابات متجري»: الموظف يقرأ نسخة مفلترة من بيانات صاحب المتجر ويرسل عمليات تنفذ هنا بصلاحياته.
// منقولة من دالة accounting-staff مال محاسبة HA (domain.mjs و processor-core.mjs نفسها)، بس على جداول HA Marketing:
// ha_store_staff / ha_store_staff_audit / ha_store_workspaces، والاشتراك من ha_app_active(owner,'store').
// إضافة/حذف الموظفين ما تصير هنا: صاحب المتجر يسويها بـ RPC (ha_store_staff_add / ha_store_request_decide ...).
import { createClient } from "npm:@supabase/supabase-js@2";
import { execute, project } from "./domain.mjs";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const MODULE = "processor";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const uuid = (v: unknown) => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
// deno-lint-ignore no-explicit-any
const checked = (r: any) => { if (r.error) throw r.error; return r.data; };

async function context(userId: string) {
  const member = checked(await db.from("ha_store_staff").select("*").eq("user_id", userId).maybeSingle());
  if (member && !member.active) throw Error("staff_access_denied");
  const ownerId = member?.owner_id || userId;
  const active = checked(await db.rpc("ha_app_active", { p_user: ownerId, p_app: "store" }));
  if (!active) throw Error("subscription_inactive");
  return { role: member ? "staff" : "owner", member, ownerId };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "unauthorized" }, 401);
    const { data: { user }, error } = await db.auth.getUser(token);
    if (error || !user) return json({ error: "unauthorized" }, 401);
    const text = await req.text();
    if (text.length > 256000) return json({ error: "request_too_large" }, 413);
    const body = JSON.parse(text || "{}");
    const { role, member, ownerId } = await context(user.id);

    if (body.action === "context") {
      return json({
        role, ownerId, moduleType: MODULE, staffLimit: 50,
        member: member ? { user_id: member.user_id, login_id: member.login_id, display_name: member.display_name, permissions: member.permissions, updated_at: member.updated_at } : null,
      });
    }
    if (role === "owner") {
      if (body.action === "list") {
        const staff = checked(await db.from("ha_store_staff").select("user_id,login_id,display_name,active,permissions,updated_at,created_at").eq("owner_id", ownerId).order("created_at"));
        const log = checked(await db.from("ha_store_staff_audit").select("id,actor_name,action,result,created_at").eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(100));
        return json({ staff, log, staffLimit: 50 });
      }
      return json({ error: "أضف الموظفين من «👷 موظفيني» داخل حسابات متجري." }, 400);
    }
    if (!["read", "command"].includes(body.action)) return json({ error: "forbidden" }, 403);
    const row = checked(await db.from("ha_store_workspaces").select("data,updated_at").eq("user_id", ownerId).maybeSingle());
    if (!row?.data) return json({ error: "صاحب المتجر يفتح حسابه ويحدث البيانات أولاً." }, 409);
    if (body.action === "read") {
      return json({ snapshot: project(row.data, MODULE, member), revision: row.updated_at, member: { ...member, owner_id: undefined }, moduleType: MODULE });
    }
    if (!uuid(body.operationId)) return json({ error: "invalid_operation_id" }, 400);
    const prior = checked(await db.from("ha_store_staff_audit").select("result").eq("id", body.operationId).eq("actor_id", user.id).eq("owner_id", ownerId).maybeSingle());
    if (prior) return json({ duplicate: true, result: prior.result });
    if (body.revision !== row.updated_at) return json({ error: "workspace_conflict" }, 409);
    const command = body.command;
    if (!command || typeof command.action !== "string") return json({ error: "invalid_command" }, 400);
    const next = execute(row.data, MODULE, member, command);
    const committed = checked(await db.rpc("ha_store_staff_commit", {
      p_owner: ownerId, p_actor: user.id, p_member_revision: member.updated_at, p_revision: row.updated_at,
      p_data: next.data, p_operation: body.operationId, p_action: command.action, p_result: next.result,
    }));
    return json(committed);
  } catch (error) {
    const message = String((error as Error)?.message || error);
    if (/staff_access_changed|staff_access_denied|subscription_inactive/.test(message)) return json({ error: "staff_access_denied" }, 403);
    if (/workspace_conflict|duplicate key/.test(message)) return json({ error: "workspace_conflict" }, 409);
    console.error("store-staff rejected", message);
    return json({ error: message.includes("not allowed") ? "عملية غير مسموحة." : message }, 400);
  }
});
