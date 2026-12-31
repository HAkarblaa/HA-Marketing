-- 2026-12-31: تخفيف إشعارات البطولات
-- * لكل بطولة يبقى إشعار واحد غير مقروء للاعب: الإشعار الجديد يحل محل القديم (مو يتكدس).
-- * «البطل: فلان مبروك» ما يوصل لكل المشتركين؛ يوصل للبطل بس («🥇 إنت البطل!»). النتيجة تنشر بقناة HA الرسمية أصلاً.
-- * نفس الإشعار لنفس الشخص ما يتكرر خلال 10 دقايق (مثل «خصمك ينتظرك»).
begin;

create or replace function public.ha_notify(p_user uuid, p_title text, p_msg text, p_link text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_tid bigint; v_msg text := p_msg;
begin
  if p_user is null then return; end if;

  if coalesce(p_link, '') like 'tournaments.html?id=%' then
    v_tid := nullif(regexp_replace(split_part(split_part(p_link, 'id=', 2), '&', 1), '\D', '', 'g'), '')::bigint;
    -- إعلان البطل: للبطل بس
    if v_msg like 'البطل:%' then
      if not exists (select 1 from public.ha_tournaments where id = v_tid and winner = p_user) then return; end if;
      v_msg := '🥇 إنت البطل! مبروك، أخذت 300 نقطة ⭐';
    end if;
    -- نفس الرسالة خلال 10 دقايق؟ لا تكررها
    if exists (select 1 from public.notifications n where n.user_id = p_user and n.message = v_msg and n.link = p_link
               and n.created_at > now() - interval '10 minutes') then return; end if;
    -- نشيل الإشعارات غير المقروءة القديمة لنفس البطولة
    if v_tid is not null then
      delete from public.notifications n
       where n.user_id = p_user and coalesce(n.is_read, false) = false
         and (n.link = 'tournaments.html?id=' || v_tid or n.link like 'tournaments.html?id=' || v_tid || '&%');
    end if;
  end if;

  begin
    insert into public.notifications(user_id, title, message, link, kind) values (p_user, p_title, v_msg, p_link, 'games');
  exception when check_violation then
    insert into public.notifications(user_id, title, message, link) values (p_user, p_title, v_msg, p_link);
  when others then raise warning 'ha_notify: %', sqlerrm;
  end;
end $$;
revoke all on function public.ha_notify(uuid, text, text, text) from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
