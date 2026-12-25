-- HA Marketing — حذف المحادثة عندي (2026-12-28). ينعاد تشغيله بأمان.
-- «حذف» = تنمسح الرسائل القديمة من عندي وتختفي المحادثة من قائمتي، والطرف الثاني تبقى عنده.
-- إذا وصلت رسالة جديدة بعدين، المحادثة ترجع تطلع بس بالرسائل الجديدة.
alter table public.ha_chat_members add column if not exists cleared_upto bigint not null default 0;

create or replace function public.ha_chat_clear(conv uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me(); top bigint;
begin
  if me is null then raise exception 'سجّل الدخول أولاً'; end if;
  select coalesce(max(id), 0) into top from public.ha_chat_messages where conversation_id = conv;
  update public.ha_chat_members
     set cleared_upto = greatest(cleared_upto, top), last_read_message_id = greatest(last_read_message_id, top), pinned = false
   where conversation_id = conv and user_id = me;
  if not found then raise exception 'المحادثة مو موجودة'; end if;
  return true;
end $$;
revoke all on function public.ha_chat_clear(uuid) from public, anon;
grant execute on function public.ha_chat_clear(uuid) to authenticated;

create or replace function public.ha_chat_list() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.ha_chat_me();
begin
  return (select coalesce(jsonb_agg(row order by (row->>'pinned')::boolean desc, row->>'last_at' desc), '[]') from (
    select jsonb_build_object(
      'id', c.id, 'kind', c.kind, 'handle', c.handle, 'is_public', c.is_public, 'about', c.about,
      'title', case when c.kind = 'direct' then coalesce(o.p->>'name','مستخدم')
                    when c.kind = 'support' and c.created_by <> me then 'دعم: ' || coalesce(public.ha_chat_profile(c.created_by)->>'name','')
                    else c.title end,
      'avatar', case when c.kind = 'direct' then o.p->>'avatar' else c.avatar_url end,
      'peer', o.p, 'role', m.role, 'muted', m.muted_until is not null and m.muted_until > now(),
      'archived', m.archived, 'pinned', m.pinned, 'last_at', c.last_message_at, 'request', m.is_request,
      'cleared', m.cleared_upto, 'peer_read', o.last_read, 'peer_delivered', o.last_delivered, 'disappear', c.disappear_seconds,
      'last', (select jsonb_build_object('id', x.id, 'kind', x.kind, 'body', left(x.body, 120), 'sender', x.sender_id,
                 'deleted', x.deleted_at is not null, 'meta', x.meta - 'path', 'at', x.created_at,
                 'sender_name', case when x.sender_id = me then null else public.ha_chat_profile(x.sender_id)->>'name' end)
               from public.ha_chat_messages x where x.id = c.last_message_id and x.id > m.cleared_upto and (x.expires_at is null or x.expires_at > now())),
      'unread', (select count(*) from public.ha_chat_messages x where x.conversation_id = c.id and x.id > greatest(m.last_read_message_id, m.cleared_upto)
                 and x.sender_id is distinct from me and x.kind <> 'system' and (x.expires_at is null or x.expires_at > now())),
      'members', case when c.kind in ('group','channel') then (select count(*) from public.ha_chat_members z where z.conversation_id = c.id) end
    ) row
    from public.ha_chat_members m
    join public.ha_chat_conversations c on c.id = m.conversation_id
    left join lateral (select public.ha_chat_profile(z.user_id) p, z.last_read_message_id last_read, z.last_delivered_message_id last_delivered
                       from public.ha_chat_members z where z.conversation_id = c.id and z.user_id <> me and c.kind = 'direct' limit 1) o on true
    where m.user_id = me
      and (c.kind <> 'direct' or c.last_message_id is not null or c.created_by = me)
      -- «حذف المحادثة» عندي: تختفي لحد ما توصل رسالة جديدة
      and not (m.cleared_upto > 0 and coalesce(c.last_message_id, 0) <= m.cleared_upto)
  ) t);
end $$;

create or replace function public.ha_chat_unread_total() returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(sum((select count(*) from public.ha_chat_messages x where x.conversation_id = m.conversation_id
      and x.id > greatest(m.last_read_message_id, m.cleared_upto) and x.sender_id is distinct from auth.uid() and x.kind <> 'system'
      and (x.expires_at is null or x.expires_at > now()))), 0)::int
  from public.ha_chat_members m where m.user_id = auth.uid() and not m.is_request and (m.muted_until is null or m.muted_until < now());
$$;
notify pgrst, 'reload schema';
