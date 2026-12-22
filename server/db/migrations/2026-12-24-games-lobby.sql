-- HA Marketing — ساحة الألعاب (مثل يلا لودو): لعب سريع (يلكالك خصم) وأفضل اللاعبين. ينعاد بأمان.
begin;

-- غرف تنتظر خصم: اللي يضغط «لعب سريع» ياخذ أقدم غرفة، وإذا ماكو يسوي غرفة ويحطها هنا
create table if not exists public.ha_game_queue (
  code text primary key check (code ~ '^[A-F0-9]{8}$'),
  game text not null check (game in ('ludo','chess','domino','dama','xo')),
  host uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists ha_game_queue_game on public.ha_game_queue(game, created_at);
alter table public.ha_game_queue enable row level security;

create or replace function public.ha_match_take(p_game text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c text;
begin
  if me is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  delete from public.ha_game_queue where created_at < now() - interval '3 minutes';
  select code into c from public.ha_game_queue where game = p_game and host <> me order by created_at limit 1 for update skip locked;
  if c is not null then delete from public.ha_game_queue where code = c; end if;
  return c;
end $$;

create or replace function public.ha_match_offer(p_game text, p_code text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  delete from public.ha_game_queue where host = me;
  insert into public.ha_game_queue(code, game, host) values (upper(p_code), p_game, me) on conflict (code) do nothing;
end $$;

create or replace function public.ha_match_cancel() returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from public.ha_game_queue where host = auth.uid();
$$;

-- كم واحد ينتظر بكل لعبة (يطلع بالساحة)
create or replace function public.ha_match_waiting() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(game, n), '{}') from (
    select game, count(*) n from public.ha_game_queue where created_at > now() - interval '3 minutes' group by game) t;
$$;

-- أفضل اللاعبين حسب النقاط والمستوى
create or replace function public.ha_top_players(p_limit int default 30) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(public.ha_chat_profile(p.id) order by p.points desc), '[]')
  from (select id, points from public.profiles where points > 0 order by points desc limit least(greatest(p_limit, 1), 100)) p;
$$;

grant execute on function public.ha_match_take(text), public.ha_match_offer(text, text), public.ha_match_cancel(),
  public.ha_match_waiting(), public.ha_top_players(int) to authenticated;
revoke execute on function public.ha_match_take(text), public.ha_match_offer(text, text), public.ha_match_cancel() from anon;

notify pgrst, 'reload schema';
commit;
