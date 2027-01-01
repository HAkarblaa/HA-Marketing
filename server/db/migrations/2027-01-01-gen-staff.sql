-- «مولدتي»: موظفين صاحب المولدة (مثلاً الجابي). يشتغلون على نفس المولدة بصلاحيات يختارها صاحبها.
-- الصلاحيات: collect (يسجل جباية) · subs (يضيف/يعدل مشتركين) · expenses (مصاريف/وقود/صيانة) · reports (التقارير)
begin;
set local lock_timeout = '15s';

alter table public.ha_gen_profiles add column if not exists perms jsonb not null default '{}'::jsonb;
alter table public.ha_gen_payments add column if not exists collected_by uuid default auth.uid();

create or replace function public.ha_gen_my_role() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(role, 'owner') from public.ha_gen_profiles where user_id = auth.uid() and active is not false limit 1
$$;
grant execute on function public.ha_gen_my_role() to authenticated;

create or replace function public.ha_gen_can(p text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select case when coalesce(role, 'owner') in ('owner', 'super_admin') then true
                               else coalesce((perms->>p)::boolean, false) end
                   from public.ha_gen_profiles where user_id = auth.uid() and active is not false limit 1), false)
$$;
grant execute on function public.ha_gen_can(text) to authenticated;

-- سياسات: الكل يشوف بيانات مولدته، والكتابة حسب الصلاحية
do $$
declare t text; perm text;
begin
  foreach t in array array['ha_gen_subscribers','ha_gen_payments','ha_gen_bills','ha_gen_expenses','ha_gen_fuel','ha_gen_maintenance'] loop
    perm := case t when 'ha_gen_subscribers' then 'subs' when 'ha_gen_payments' then 'collect' when 'ha_gen_bills' then 'collect' else 'expenses' end;
    execute format('drop policy if exists own_ws on public.%I', t);
    execute format('drop policy if exists ws_read on public.%I', t);
    execute format('drop policy if exists ws_ins on public.%I', t);
    execute format('drop policy if exists ws_upd on public.%I', t);
    execute format('drop policy if exists ws_del on public.%I', t);
    execute format('create policy ws_read on public.%I for select to authenticated using (workspace_id = public.ha_gen_my_workspace_id())', t);
    execute format('create policy ws_ins on public.%I for insert to authenticated with check (workspace_id = public.ha_gen_my_workspace_id() and public.ha_gen_can(%L))', t, perm);
    execute format('create policy ws_upd on public.%I for update to authenticated using (workspace_id = public.ha_gen_my_workspace_id() and public.ha_gen_can(%L)) with check (workspace_id = public.ha_gen_my_workspace_id())', t, perm);
    -- الحذف: صاحب المولدة، أو صلاحية المشتركين/المصاريف لجداولها (الجباية تنحذف بس من صاحبها)
    execute format('create policy ws_del on public.%I for delete to authenticated using (workspace_id = public.ha_gen_my_workspace_id() and public.ha_gen_can(%L))', t,
                   case when t in ('ha_gen_payments','ha_gen_bills') then 'owner_only' else perm end);
  end loop;
end $$;

-- صاحب المولدة: موظفيني
create or replace function public.ha_gen_staff_list()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare ws uuid := public.ha_gen_my_workspace_id(); m text := public.ha_gen_month_now(); res jsonb;
begin
  if ws is null or public.ha_gen_my_role() not in ('owner', 'super_admin') then return jsonb_build_object('error', 'بس صاحب المولدة'); end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', p.user_id, 'name', coalesce(pr.full_name, p.display_name), 'username', pr.username,
      'role', p.role, 'perms', p.perms, 'active', p.active is not false, 'me', p.user_id = auth.uid(),
      'month_sum', coalesce((select sum(pm.amount) from public.ha_gen_payments pm where pm.workspace_id = ws and pm.collected_by = p.user_id
                              and to_char(coalesce(pm.bill_month, pm.payment_date::date), 'YYYY-MM') = m), 0),
      'month_count', (select count(*) from public.ha_gen_payments pm where pm.workspace_id = ws and pm.collected_by = p.user_id
                              and to_char(coalesce(pm.bill_month, pm.payment_date::date), 'YYYY-MM') = m)
    ) order by (p.user_id = auth.uid()) desc, p.created_at), '[]'::jsonb) into res
  from public.ha_gen_profiles p left join public.profiles pr on pr.id = p.user_id
  where p.workspace_id = ws;
  return jsonb_build_object('month', m, 'staff', res);
end $$;
grant execute on function public.ha_gen_staff_list() to authenticated;

create or replace function public.ha_gen_staff_add(p_username text, p_perms jsonb default '{"collect":true}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare ws uuid := public.ha_gen_my_workspace_id(); u uuid; nm text; un text; cur record; gname text; clean jsonb;
begin
  if ws is null or public.ha_gen_my_role() not in ('owner', 'super_admin') then return jsonb_build_object('error', 'بس صاحب المولدة يضيف موظفين'); end if;
  select id, coalesce(full_name, username), username into u, nm, un from public.profiles
   where lower(username) = lower(ltrim(btrim(coalesce(p_username, '')), '@')) limit 1;
  if u is null then return jsonb_build_object('error', 'ما لكينا حساب بهذا اليوزر'); end if;
  if u = auth.uid() then return jsonb_build_object('error', 'هذا حسابك'); end if;
  select * into cur from public.ha_gen_profiles where user_id = u;
  if cur.user_id is not null and cur.workspace_id <> ws then
    -- عنده مولدة ثانية: نسمح بس إذا مولدته فارغة (فتح «مولدتي» وما سجل شي)
    if coalesce(cur.role, 'owner') <> 'owner'
       or exists (select 1 from public.ha_gen_subscribers where workspace_id = cur.workspace_id)
       or exists (select 1 from public.ha_gen_payments where workspace_id = cur.workspace_id) then
      return jsonb_build_object('error', 'هذا الشخص عنده مولدة ثانية بيها بيانات أو موظف عند غيرك');
    end if;
    delete from public.ha_gen_profiles where user_id = u;
    delete from public.ha_gen_workspaces w where w.id = cur.workspace_id
      and not exists (select 1 from public.ha_gen_profiles x where x.workspace_id = w.id);
  elsif cur.user_id is not null and cur.workspace_id = ws and coalesce(cur.role, 'owner') in ('owner', 'super_admin') then
    return jsonb_build_object('error', 'هذا صاحب المولدة');
  end if;
  clean := jsonb_build_object(
    'collect', coalesce((p_perms->>'collect')::boolean, true), 'subs', coalesce((p_perms->>'subs')::boolean, false),
    'expenses', coalesce((p_perms->>'expenses')::boolean, false), 'reports', coalesce((p_perms->>'reports')::boolean, false));
  insert into public.ha_gen_profiles(user_id, workspace_id, username, display_name, role, active, perms)
  values (u, ws, coalesce(un, 'staff'), nm, 'staff', true, clean)
  on conflict (user_id) do update set workspace_id = excluded.workspace_id, role = 'staff', active = true, perms = excluded.perms, display_name = excluded.display_name;
  select coalesce(nullif(btrim(generator_name), ''), 'المولدة') into gname from public.ha_gen_workspaces where id = ws;
  begin
    insert into public.notifications(user_id, title, message, link, kind)
    values (u, '👷 صرت موظف بـ' || gname, 'صاحب المولدة ضافك موظف. افتح «⚡ مولدتي» من القائمة وتشتغل على نفس المولدة.', 'my-generator.html', 'generator');
  exception when others then null; end;
  return jsonb_build_object('ok', true, 'name', nm);
end $$;
grant execute on function public.ha_gen_staff_add(text, jsonb) to authenticated;

create or replace function public.ha_gen_staff_set(p_user uuid, p_perms jsonb, p_active boolean default true)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare ws uuid := public.ha_gen_my_workspace_id();
begin
  if ws is null or public.ha_gen_my_role() not in ('owner', 'super_admin') then return jsonb_build_object('error', 'بس صاحب المولدة'); end if;
  update public.ha_gen_profiles set
    perms = jsonb_build_object('collect', coalesce((p_perms->>'collect')::boolean, false), 'subs', coalesce((p_perms->>'subs')::boolean, false),
                               'expenses', coalesce((p_perms->>'expenses')::boolean, false), 'reports', coalesce((p_perms->>'reports')::boolean, false)),
    active = coalesce(p_active, true)
  where user_id = p_user and workspace_id = ws and role = 'staff';
  if not found then return jsonb_build_object('error', 'الموظف مو موجود'); end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_gen_staff_set(uuid, jsonb, boolean) to authenticated;

create or replace function public.ha_gen_staff_remove(p_user uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare ws uuid := public.ha_gen_my_workspace_id();
begin
  if ws is null or public.ha_gen_my_role() not in ('owner', 'super_admin') then return jsonb_build_object('error', 'بس صاحب المولدة'); end if;
  delete from public.ha_gen_profiles where user_id = p_user and workspace_id = ws and role = 'staff';
  if not found then return jsonb_build_object('error', 'الموظف مو موجود'); end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.ha_gen_staff_remove(uuid) to authenticated;

-- الموظف: معلوماتي (مولدة منو، صلاحياتي)
create or replace function public.ha_gen_me()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('role', coalesce(p.role, 'owner'), 'perms', p.perms,
           'generator', coalesce(nullif(btrim(w.generator_name), ''), 'المولدة'), 'owner', w.owner_name)
  from public.ha_gen_profiles p join public.ha_gen_workspaces w on w.id = p.workspace_id
  where p.user_id = auth.uid() and p.active is not false limit 1
$$;
grant execute on function public.ha_gen_me() to authenticated;

-- أسماء الي استلموا كل دفعة (لصاحب المولدة والموظفين)
create or replace function public.ha_gen_collectors()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(pm.id::text, coalesce(pr.full_name, pr.username, '')), '{}'::jsonb)
  from public.ha_gen_payments pm left join public.profiles pr on pr.id = pm.collected_by
  where pm.workspace_id = public.ha_gen_my_workspace_id() and pm.collected_by is not null
$$;
grant execute on function public.ha_gen_collectors() to authenticated;

commit;
notify pgrst, 'reload schema';
