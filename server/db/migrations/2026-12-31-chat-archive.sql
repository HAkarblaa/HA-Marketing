-- 2026-12-31: أرشيف الرسائل المحذوفة والمعدّلة (حماية من التهديد والإساءة)
-- * أي رسالة تنحذف (للكل، مختفية، أو من الإدارة) أو يتعدل نصها، تنحفظ نسختها القديمة هنا 90 يوم.
-- * الملفات ما تنمسح وقت الحذف؛ تنمسح وية الأرشيف بعد 90 يوم.
-- * محد يقرا الأرشيف غير الأدمن الرئيسي، وبس عن طريق بلاغ (ha_admin_report_evidence)، وكل فتحة تنسجل بـ ha_admin_audit.
begin;

create table if not exists public.ha_chat_archive (
  id bigserial primary key,
  message_id bigint not null,
  conversation_id uuid not null,
  sender_id uuid,
  kind text,
  body text,
  meta jsonb,
  msg_created_at timestamptz,
  action text not null check (action in ('deleted','edited','expired')),
  actor uuid,
  archived_at timestamptz not null default now()
);
create index if not exists ha_chat_archive_conv on public.ha_chat_archive(conversation_id, msg_created_at);
create index if not exists ha_chat_archive_old on public.ha_chat_archive(archived_at);
alter table public.ha_chat_archive enable row level security;
-- ماكو policies: محد يوصله غير الدوال تحت.

create or replace function public.ha_chat_archive_trg() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare act text;
begin
  if old.deleted_at is null and new.deleted_at is not null then
    act := case when old.expires_at is not null and old.expires_at <= now() then 'expired' else 'deleted' end;
  elsif old.deleted_at is null and new.body is distinct from old.body and old.body is not null then
    act := 'edited';
  else
    return new;
  end if;
  insert into public.ha_chat_archive(message_id, conversation_id, sender_id, kind, body, meta, msg_created_at, action, actor)
  values (old.id, old.conversation_id, old.sender_id, old.kind, old.body, old.meta, old.created_at, act, auth.uid());
  return new;
end $$;
drop trigger if exists ha_chat_archive_trg on public.ha_chat_messages;
create trigger ha_chat_archive_trg before update on public.ha_chat_messages
  for each row execute function public.ha_chat_archive_trg();

-- الحذف: نفس الصلاحيات القديمة، بس الملف يبقى (ينمسح بعد 90 يوم)
create or replace function public.ha_chat_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); m record;
begin
  select * into m from public.ha_chat_messages where id = p_id;
  if m.id is null or m.deleted_at is not null then return; end if;
  if m.sender_id <> me and coalesce(public.ha_chat_role(m.conversation_id),'') not in ('owner','admin') then
    raise exception 'ما تكدر تحذف هاي الرسالة';
  end if;
  if m.sender_id = me or (select kind from public.ha_chat_conversations where id = m.conversation_id) in ('group','channel') then
    update public.ha_chat_messages set body = null, meta = '{}'::jsonb, deleted_at = now() where id = p_id;
  end if;
end $$;

create or replace function public.ha_chat_purge_expired() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  for r in select id from public.ha_chat_messages where expires_at < now() and deleted_at is null limit 300 loop
    update public.ha_chat_messages set body = null, meta = '{}'::jsonb, deleted_at = now() where id = r.id;
  end loop;
  delete from public.ha_stories where expires_at < now() - interval '1 day';
  -- الأرشيف الأقدم من 90 يوم ينمسح ويا ملفاته
  for r in select id, meta from public.ha_chat_archive where archived_at < now() - interval '90 days' limit 300 loop
    if r.meta ? 'path' then delete from storage.objects where bucket_id = 'ha-chat' and name = r.meta->>'path'; end if;
    delete from public.ha_chat_archive where id = r.id;
  end loop;
end $$;
revoke all on function public.ha_chat_purge_expired() from public, anon, authenticated;

-- سجل المحادثة المرتبطة ببلاغ، ويا الرسائل المحذوفة والنص قبل التعديل. للأدمن الرئيسي بس.
create or replace function public.ha_admin_report_evidence(p_report_id bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.ha_reports; conv uuid; out jsonb; center timestamptz;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'للأدمن الرئيسي بس' using errcode = '42501'; end if;
  select * into r from public.ha_reports where id = p_report_id;
  if r.id is null then raise exception 'البلاغ مو موجود'; end if;
  if r.target_type = 'message' then
    select conversation_id, created_at into conv, center from public.ha_chat_messages where id = r.target_id::bigint;
    if conv is null then select conversation_id, msg_created_at into conv, center from public.ha_chat_archive where message_id = r.target_id::bigint limit 1; end if;
  elsif r.target_type = 'conversation' then
    conv := r.target_id::uuid;
  elsif r.target_user is not null then
    -- المحادثة الخاصة بين المبلِّغ والمبلَّغ عليه
    select c.id into conv from public.ha_chat_conversations c
     where c.kind = 'direct'
       and exists (select 1 from public.ha_chat_members a where a.conversation_id = c.id and a.user_id = r.reporter)
       and exists (select 1 from public.ha_chat_members b where b.conversation_id = c.id and b.user_id = r.target_user)
     limit 1;
  end if;
  if conv is null then return jsonb_build_object('conversation', null, 'messages', '[]'::jsonb); end if;
  center := coalesce(center, now());

  insert into public.ha_admin_audit(admin_id, action, target, detail)
  values (auth.uid(), 'view_report_evidence', r.target_user, jsonb_build_object('report', r.id, 'conversation', conv));

  with live as (
    select m.id, m.sender_id, m.kind, m.body, m.meta, m.created_at, m.deleted_at, m.edited_at
      from public.ha_chat_messages m
     where m.conversation_id = conv and m.kind <> 'system'
       and m.created_at between center - interval '7 days' and center + interval '2 days'
  ), arch as (
    select distinct on (a.message_id) a.message_id, a.body, a.meta, a.action, a.archived_at
      from public.ha_chat_archive a where a.conversation_id = conv
     order by a.message_id, a.archived_at asc
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', l.id, 'at', l.created_at, 'kind', l.kind,
      'sender', l.sender_id, 'sender_name', (select full_name from public.profiles p where p.id = l.sender_id),
      'body', case when l.deleted_at is not null then a.body else l.body end,
      'file', case when l.deleted_at is not null then a.meta->>'path' else l.meta->>'path' end,
      'file_name', coalesce(case when l.deleted_at is not null then a.meta->>'name' else l.meta->>'name' end, ''),
      'deleted_at', l.deleted_at,
      'expired', a.action = 'expired',
      'original', case when l.deleted_at is null and a.action = 'edited' then a.body end,
      'reported', r.target_type = 'message' and l.id = r.target_id::bigint
    ) order by l.created_at), '[]'::jsonb) into out
    from (select * from live order by created_at desc limit 300) l
    left join arch a on a.message_id = l.id;

  return jsonb_build_object('conversation', conv,
    'kind', (select kind from public.ha_chat_conversations where id = conv),
    'reporter', r.reporter, 'target', r.target_user, 'messages', out);
end $$;
grant execute on function public.ha_admin_report_evidence(bigint) to authenticated;

-- الأدمن الرئيسي يكدر يفتح ملفات المحادثات (للأدلة بس، من صفحة البلاغات)
drop policy if exists ha_chat_files_super_admin_read on storage.objects;
create policy ha_chat_files_super_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'ha-chat' and coalesce(public.is_super_admin(), false));

notify pgrst, 'reload schema';
commit;
