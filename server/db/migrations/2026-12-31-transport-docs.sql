-- 2026-12-31: بلاغات الرحلات + وثائق السواق والفنيين والمتاجر
begin;

create or replace function public.ha_report(p_type text, p_id text, p_reason text, p_details text default null) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); tu uuid; snap jsonb; rid bigint;
begin
  if (select count(*) from public.ha_reports where reporter = me and created_at > now() - interval '1 hour') >= 15 then
    raise exception 'بلّغت هواية، حاول بعدين';
  end if;
  if p_type = 'message' then
    select m.sender_id, jsonb_build_object('kind', m.kind, 'body', left(m.body, 1000), 'meta', m.meta - 'path', 'conversation_id', m.conversation_id, 'at', m.created_at)
      into tu, snap from public.ha_chat_messages m where m.id = p_id::bigint and public.ha_chat_is_member(m.conversation_id);
    if snap is null then raise exception 'الرسالة مو موجودة'; end if;
  elsif p_type = 'story' then
    select s.user_id, jsonb_build_object('kind', s.kind, 'body', s.body, 'path', s.path, 'at', s.created_at)
      into tu, snap from public.ha_stories s where s.id = p_id::uuid and public.ha_story_can_see(s.user_id);
    if snap is null then raise exception 'الستوري مو موجودة'; end if;
  elsif p_type = 'user' then
    tu := p_id::uuid; snap := public.ha_chat_profile(tu);
    if snap is null then raise exception 'المستخدم مو موجود'; end if;
  elsif p_type = 'conversation' then
    if not public.ha_chat_is_member(p_id::uuid) then raise exception 'مو عضو' using errcode = '42501'; end if;
    select jsonb_build_object('title', c.title, 'kind', c.kind, 'handle', c.handle) into snap from public.ha_chat_conversations c where c.id = p_id::uuid;
  elsif p_type in ('taxi_ride', 'delivery_ride') then
    -- 2026-12-31: بلاغ عن رحلة تكسي/توصيل (p_id = رقم الرحلة بـ Firebase|رقم حساب السائق اختياري)
    begin tu := nullif(split_part(p_id, '|', 2), '')::uuid; exception when others then tu := null; end;
    snap := jsonb_build_object('ride_id', split_part(p_id, '|', 1), 'kind', p_type);
  else raise exception 'نوع غير صحيح';
  end if;
  if tu = me then raise exception 'ما تكدر تبلّغ على نفسك'; end if;
  insert into public.ha_reports(reporter, target_type, target_id, target_user, reason, details, snapshot)
    values (me, p_type, p_id, tu, p_reason, nullif(btrim(coalesce(p_details,'')),''), snap) returning id into rid;
  -- إشعار للإدارة
  begin
    insert into public.notifications(user_id, title, message, link, kind)
      select a.user_id, 'بلاغ جديد 🚩', 'وصل بلاغ جديد يحتاج مراجعة', 'admin-reports.html', 'report' from public.app_admins a where a.is_active;
  exception when others then null;
  end;
  return rid;
end $$;

-- ===== وثائق الشغل (هوية، إجازة سوق، سنوية، إجازة محل) =====
insert into storage.buckets (id, name, public) values ('work-docs', 'work-docs', false)
on conflict (id) do update set public = false;

drop policy if exists work_docs_insert_own on storage.objects;
create policy work_docs_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'work-docs' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists work_docs_read on storage.objects;
create policy work_docs_read on storage.objects for select to authenticated
  using (bucket_id = 'work-docs' and (split_part(name, '/', 1) = auth.uid()::text or coalesce(public.ha_is_admin(), false) or coalesce(public.is_super_admin(), false)));
drop policy if exists work_docs_delete_own on storage.objects;
create policy work_docs_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'work-docs' and split_part(name, '/', 1) = auth.uid()::text);

create table if not exists public.ha_work_docs (
  id bigserial primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  role text not null check (role in ('driver','provider','seller','other')),
  kind text not null check (kind in ('id_front','id_back','license','car_reg','shop_license','other')),
  path text not null,
  status text not null default 'pending' check (status in ('pending','ok','rejected')),
  note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid
);
create index if not exists ha_work_docs_user on public.ha_work_docs(user_id, created_at desc);
alter table public.ha_work_docs enable row level security;
drop policy if exists ha_work_docs_own_insert on public.ha_work_docs;
create policy ha_work_docs_own_insert on public.ha_work_docs for insert to authenticated
  with check (user_id = auth.uid() and split_part(path, '/', 1) = auth.uid()::text);
drop policy if exists ha_work_docs_read on public.ha_work_docs;
create policy ha_work_docs_read on public.ha_work_docs for select to authenticated
  using (user_id = auth.uid() or coalesce(public.ha_is_admin(), false) or coalesce(public.is_super_admin(), false));
drop policy if exists ha_work_docs_own_delete on public.ha_work_docs;
create policy ha_work_docs_own_delete on public.ha_work_docs for delete to authenticated
  using (user_id = auth.uid() and status <> 'ok');
grant select, insert, delete on public.ha_work_docs to authenticated;
grant usage, select on sequence public.ha_work_docs_id_seq to authenticated;

create or replace function public.ha_admin_doc_set(p_id bigint, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid;
begin
  if not (coalesce(public.ha_is_admin(), false) or coalesce(public.is_super_admin(), false)) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_status not in ('pending','ok','rejected') then raise exception 'Invalid status'; end if;
  update public.ha_work_docs set status = p_status, note = nullif(btrim(coalesce(p_note, '')), ''), reviewed_at = now(), reviewed_by = auth.uid()
   where id = p_id returning user_id into u;
  if u is null then raise exception 'الوثيقة مو موجودة'; end if;
  if p_status = 'rejected' then
    begin perform public.ha_try_notify(u, '📎 وثيقة تحتاج إعادة رفع', coalesce(nullif(btrim(p_note), ''), 'الصورة مو واضحة، ارفعها مرة ثانية'), 'general'); exception when others then null; end;
  end if;
end $$;
grant execute on function public.ha_admin_doc_set(bigint, text, text) to authenticated;

-- عدد الوثائق اللي تنتظر مراجعة بلوحة الإدارة
do $$ declare src text;
begin
  select pg_get_functiondef('public.ha_admin_pending_counts()'::regprocedure) into src;
  if position('ha_work_docs' in src) = 0 then
    src := replace(src, '  return out;
end',
      '  begin select count(distinct user_id) into n from public.ha_work_docs where status = ''pending''; out := out || jsonb_build_object(''docs'', n); exception when others then null; end;
  return out;
end');
    execute src;
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
