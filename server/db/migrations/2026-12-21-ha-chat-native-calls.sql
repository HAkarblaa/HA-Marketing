-- HA Marketing — رنين المكالمات بالتطبيق مثل الواتساب
-- 1) لمن يتوقف الرنين عند شخص (ردّ، رفض، فاتت، أو المتصل لغى) نبلّغ تطبيقه حتى يوقف الرنين.
-- 2) زر «رفض» بشاشة المكالمة بالتطبيق يرفض المكالمة بدون ما يفتح التطبيق
--    (يتأكد من الجهاز عن طريق توكن الإشعارات المسجّل للحساب).
begin;

create or replace function public.ha_chat_push_trigger() returns trigger
language plpgsql security definer set search_path = public, net, pg_temp as $$
begin
  if tg_table_name = 'ha_chat_messages' then
    if new.kind <> 'system' then
      perform net.http_post(url := 'https://marketing.hakrb.cc/functions/v1/ha-chat-push',
        body := jsonb_build_object('message_id', new.id), timeout_milliseconds := 15000);
    end if;
  elsif tg_table_name = 'ha_chat_calls' then
    perform net.http_post(url := 'https://marketing.hakrb.cc/functions/v1/ha-chat-push',
      body := jsonb_build_object('call_id', new.id), timeout_milliseconds := 15000);
  elsif tg_table_name = 'ha_chat_call_participants' then
    if old.state = 'ringing' and new.state is distinct from 'ringing' then
      perform net.http_post(url := 'https://marketing.hakrb.cc/functions/v1/ha-chat-push',
        body := jsonb_build_object('call_end', new.call_id, 'user_id', new.user_id, 'state', new.state),
        timeout_milliseconds := 15000);
    end if;
  end if;
  return new;
end $$;
revoke all on function public.ha_chat_push_trigger() from public, anon, authenticated;

drop trigger if exists ha_chat_call_parts_push on public.ha_chat_call_participants;
create trigger ha_chat_call_parts_push after update of state on public.ha_chat_call_participants
  for each row execute function public.ha_chat_push_trigger();

create or replace function public.ha_chat_call_decline_native(p_call uuid, p_token text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid;
begin
  if p_call is null or coalesce(length(p_token), 0) < 20 then return false; end if;
  select t.user_id into uid from public.push_tokens t where t.token = p_token and t.enabled limit 1;
  if uid is null then return false; end if;
  if not exists (select 1 from public.ha_chat_call_participants
                 where call_id = p_call and user_id = uid and state = 'ringing') then return false; end if;
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform public.ha_chat_call_update(p_call, 'declined');
  return true;
end $$;
revoke all on function public.ha_chat_call_decline_native(uuid, text) from public;
grant execute on function public.ha_chat_call_decline_native(uuid, text) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
