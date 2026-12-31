-- 2026-12-31: «دوري الأصدقاء»: أي مستخدم يسوي دوري خاص (ألعاب التطبيق أو كرة قدم بالواقع)، يدعو أصدقاءه برابط/كود،
-- ينسوى كروب دردشة للدوري تلقائياً، جدول مباريات (كلمن يلعب ويا كلمن)، نتائج يسجّلها اللاعب ويأكدها خصمه، وترتيب بالنقاط.
begin;
set local lock_timeout = '15s';

create table if not exists public.ha_fleagues (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  name text not null check (char_length(name) between 2 and 60),
  kind text not null check (kind in ('game', 'football')),
  game text check (game in ('ludo', 'domino', 'chess', 'dama', 'xo')),
  code text not null unique,
  status text not null default 'open' check (status in ('open', 'running', 'done')),
  max_members int not null default 16 check (max_members between 2 and 32),
  double_round boolean not null default false,
  chat_id uuid,
  winner uuid,
  created_at timestamptz not null default now(),
  started_at timestamptz
);
create table if not exists public.ha_fleague_members (
  league_id uuid not null references public.ha_fleagues(id) on delete cascade,
  user_id uuid not null,
  team text,
  joined_at timestamptz not null default now(),
  primary key (league_id, user_id)
);
create index if not exists ha_fleague_members_user on public.ha_fleague_members(user_id);
create table if not exists public.ha_fleague_matches (
  id bigserial primary key,
  league_id uuid not null references public.ha_fleagues(id) on delete cascade,
  round int not null,
  home uuid not null,
  away uuid not null,
  home_score int,
  away_score int,
  status text not null default 'pending' check (status in ('pending', 'reported', 'confirmed', 'disputed')),
  reported_by uuid,
  updated_at timestamptz not null default now()
);
create index if not exists ha_fleague_matches_l on public.ha_fleague_matches(league_id, round, id);
alter table public.ha_fleagues enable row level security;
alter table public.ha_fleague_members enable row level security;
alter table public.ha_fleague_matches enable row level security;

create or replace function public.ha_fl_game_label(p text) returns text language sql immutable as $$
  select case p when 'ludo' then 'لودو' when 'domino' then 'دومينو' when 'chess' then 'شطرنج' when 'dama' then 'دامة' when 'xo' then 'XO' else 'كرة قدم' end;
$$;

create or replace function public.ha_fl_is_member(p_league uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.ha_fleague_members where league_id = p_league and user_id = auth.uid());
$$;

create or replace function public.ha_fl_sys(p_league uuid, p_body text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c uuid; mid bigint;
begin
  select chat_id into c from public.ha_fleagues where id = p_league;
  if c is null then return; end if;
  insert into public.ha_chat_messages(conversation_id, sender_id, kind, body) values (c, auth.uid(), 'system', left(p_body, 500)) returning id into mid;
  update public.ha_chat_conversations set last_message_at = now(), last_message_id = mid where id = c;
exception when others then null;
end $$;
revoke all on function public.ha_fl_sys(uuid, text) from public, anon, authenticated;

create or replace function public.ha_fl_notify_all(p_league uuid, p_title text, p_msg text, p_except uuid default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.notifications(user_id, title, message, link, kind)
    select m.user_id, p_title, p_msg, 'friend-league.html?id=' || p_league, 'league' from public.ha_fleague_members m where m.league_id = p_league and m.user_id is distinct from p_except;
exception when others then null;
end $$;
revoke all on function public.ha_fl_notify_all(uuid, text, text, uuid) from public, anon, authenticated;

create or replace function public.ha_fleague_create(p_name text, p_kind text, p_game text default null, p_team text default null, p_max int default 16, p_double boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); l public.ha_fleagues; c uuid; cd text;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_kind not in ('game', 'football') then raise exception 'نوع غلط'; end if;
  if p_kind = 'game' and coalesce(p_game, '') not in ('ludo', 'domino', 'chess', 'dama', 'xo') then raise exception 'اختار اللعبة'; end if;
  if (select count(*) from public.ha_fleagues where owner_id = me and status <> 'done') >= 5 then raise exception 'عندك 5 دوريات شغّالة، خلّص وحد أول'; end if;
  cd := public.ha_biz_newcode('L');
  insert into public.ha_chat_conversations(kind, title, about, created_by) values ('group', left('🏆 ' || btrim(p_name), 80), 'كروب دوري الأصدقاء', me) returning id into c;
  insert into public.ha_chat_members(conversation_id, user_id, role) values (c, me, 'owner');
  insert into public.ha_fleagues(owner_id, name, kind, game, code, max_members, double_round, chat_id)
    values (me, btrim(p_name), p_kind, case when p_kind = 'game' then p_game end, cd, greatest(2, least(coalesce(p_max, 16), 32)), coalesce(p_double, false), c) returning * into l;
  insert into public.ha_fleague_members(league_id, user_id, team) values (l.id, me, left(nullif(btrim(coalesce(p_team, '')), ''), 40));
  perform public.ha_fl_sys(l.id, '🏆 انسوى الدوري. دز كود الدعوة ' || cd || ' لأصدقائك');
  return jsonb_build_object('id', l.id, 'code', cd);
end $$;
grant execute on function public.ha_fleague_create(text, text, text, text, int, boolean) to authenticated;

create or replace function public.ha_fleague_public(p_code text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', l.id, 'name', l.name, 'kind', l.kind, 'game', l.game, 'game_label', public.ha_fl_game_label(l.game), 'status', l.status,
    'owner', (select coalesce(full_name, username) from public.profiles where id = l.owner_id),
    'members', (select count(*) from public.ha_fleague_members where league_id = l.id), 'max', l.max_members)
  from public.ha_fleagues l where l.code = upper(btrim(p_code));
$$;
grant execute on function public.ha_fleague_public(text) to anon, authenticated;

create or replace function public.ha_fleague_join(p_code text, p_team text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); l public.ha_fleagues; nm text;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'login'); end if;
  select * into l from public.ha_fleagues where code = upper(btrim(coalesce(p_code, '')));
  if not found then return jsonb_build_object('ok', false, 'why', 'code'); end if;
  if exists (select 1 from public.ha_fleague_members where league_id = l.id and user_id = me) then return jsonb_build_object('ok', true, 'already', true, 'id', l.id); end if;
  if l.status <> 'open' then return jsonb_build_object('ok', false, 'why', 'started'); end if;
  if (select count(*) from public.ha_fleague_members where league_id = l.id) >= l.max_members then return jsonb_build_object('ok', false, 'why', 'full'); end if;
  if l.kind = 'football' and coalesce(btrim(p_team), '') = '' then return jsonb_build_object('ok', false, 'why', 'team'); end if;
  insert into public.ha_fleague_members(league_id, user_id, team) values (l.id, me, left(nullif(btrim(coalesce(p_team, '')), ''), 40));
  if l.chat_id is not null then insert into public.ha_chat_members(conversation_id, user_id, role) values (l.chat_id, me, 'member') on conflict do nothing; end if;
  select coalesce(full_name, username, 'لاعب') into nm from public.profiles where id = me;
  perform public.ha_fl_sys(l.id, '👋 ' || nm || coalesce(' (' || nullif(btrim(p_team), '') || ')', '') || ' انضم للدوري');
  begin insert into public.notifications(user_id, title, message, link, kind) values (l.owner_id, 'لاعب جديد بدوريك 🏆', nm || ' انضم لـ ' || l.name, 'friend-league.html?id=' || l.id, 'league'); exception when others then null; end;
  return jsonb_build_object('ok', true, 'id', l.id);
end $$;
grant execute on function public.ha_fleague_join(text, text) to authenticated;

-- بدء الدوري: جدول «كلمن يلعب ويا كلمن» (دور واحد أو ذهاب وإياب)
create or replace function public.ha_fleague_start(p_id uuid) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.ha_fleagues; ids uuid[]; n int; r int; i int; a uuid; b uuid; cnt int := 0; tmp uuid[];
begin
  select * into l from public.ha_fleagues where id = p_id and owner_id = auth.uid() for update;
  if not found then raise exception 'Not allowed'; end if;
  if l.status <> 'open' then raise exception 'الدوري بادي'; end if;
  select array_agg(user_id order by random()) into ids from public.ha_fleague_members where league_id = p_id;
  n := coalesce(array_length(ids, 1), 0);
  if n < 2 then raise exception 'لازم لاعبين اثنين على الأقل'; end if;
  if n % 2 = 1 then ids := ids || null::uuid; n := n + 1; end if;
  for r in 1..(n - 1) loop
    for i in 1..(n / 2) loop
      a := ids[i]; b := ids[n + 1 - i];
      if a is not null and b is not null then
        if r % 2 = 0 then tmp := array[a, b]; a := tmp[2]; b := tmp[1]; end if;
        insert into public.ha_fleague_matches(league_id, round, home, away) values (p_id, r, a, b); cnt := cnt + 1;
        if l.double_round then insert into public.ha_fleague_matches(league_id, round, home, away) values (p_id, r + n - 1, b, a); cnt := cnt + 1; end if;
      end if;
    end loop;
    -- تدوير: الأول ثابت والباقي يدورون
    ids := array[ids[1]] || ids[n:n] || ids[2:n - 1];
  end loop;
  update public.ha_fleagues set status = 'running', started_at = now() where id = p_id;
  perform public.ha_fl_sys(p_id, '🚀 بدأ الدوري! ' || cnt || ' مباراة. شوفوا جدول المباريات بصفحة الدوري');
  perform public.ha_fl_notify_all(p_id, 'بدأ الدوري 🚀', l.name || ': انطلع جدول المباريات', auth.uid());
  return cnt;
end $$;
grant execute on function public.ha_fleague_start(uuid) to authenticated;

create or replace function public.ha_fleague_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare l public.ha_fleagues;
begin
  select * into l from public.ha_fleagues where id = p_id;
  if not found or not public.ha_fl_is_member(p_id) then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'league', jsonb_build_object('id', l.id, 'name', l.name, 'kind', l.kind, 'game', l.game, 'game_label', public.ha_fl_game_label(l.game), 'code', l.code, 'status', l.status,
      'owner', l.owner_id = auth.uid(), 'owner_id', l.owner_id, 'chat_id', l.chat_id, 'max', l.max_members, 'double_round', l.double_round, 'winner', l.winner, 'me', auth.uid()),
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', coalesce(p.full_name, p.username, ''), 'avatar_url', p.avatar_url, 'team', m.team) order by m.joined_at)
       from public.ha_fleague_members m left join public.profiles p on p.id = m.user_id where m.league_id = p_id), '[]'::jsonb),
    'table', coalesce((select jsonb_agg(t order by t.pts desc, t.gd desc, t.gf desc, t.name) from (
       select m.user_id as id, coalesce(m.team, p.full_name, p.username, '') as name, p.avatar_url,
         count(x.id) as pl,
         count(*) filter (where x.mine > x.theirs) as w, count(*) filter (where x.mine = x.theirs) as d, count(*) filter (where x.mine < x.theirs) as l,
         coalesce(sum(x.mine), 0) as gf, coalesce(sum(x.theirs), 0) as ga, coalesce(sum(x.mine), 0) - coalesce(sum(x.theirs), 0) as gd,
         count(*) filter (where x.mine > x.theirs) * 3 + count(*) filter (where x.mine = x.theirs) as pts
       from public.ha_fleague_members m left join public.profiles p on p.id = m.user_id
       left join lateral (
         select mm.id, case when mm.home = m.user_id then mm.home_score else mm.away_score end as mine, case when mm.home = m.user_id then mm.away_score else mm.home_score end as theirs
           from public.ha_fleague_matches mm where mm.league_id = p_id and mm.status = 'confirmed' and (mm.home = m.user_id or mm.away = m.user_id)) x on true
       where m.league_id = p_id group by m.user_id, m.team, p.full_name, p.username, p.avatar_url) t), '[]'::jsonb),
    'matches', coalesce((select jsonb_agg(jsonb_build_object('id', mm.id, 'round', mm.round, 'home', mm.home, 'away', mm.away, 'hs', mm.home_score, 'as', mm.away_score,
       'status', mm.status, 'reported_by', mm.reported_by) order by mm.round, mm.id) from public.ha_fleague_matches mm where mm.league_id = p_id), '[]'::jsonb));
end $$;
grant execute on function public.ha_fleague_get(uuid) to authenticated;

create or replace function public.ha_fl_check_done(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.ha_fleagues; w uuid; nm text;
begin
  select * into l from public.ha_fleagues where id = p_id;
  if l.status <> 'running' or exists (select 1 from public.ha_fleague_matches where league_id = p_id and status <> 'confirmed') then return; end if;
  select (t->>'id')::uuid, t->>'name' into w, nm from jsonb_array_elements((public.ha_fleague_get(p_id))->'table') t limit 1;
  update public.ha_fleagues set status = 'done', winner = w where id = p_id;
  perform public.ha_fl_sys(p_id, '🏆 خلص الدوري! البطل: ' || coalesce(nm, '') || ' 🎉');
  perform public.ha_fl_notify_all(p_id, 'خلص الدوري 🏆', 'بطل ' || l.name || ': ' || coalesce(nm, ''), null);
exception when others then null;
end $$;
revoke all on function public.ha_fl_check_done(uuid) from public, anon, authenticated;

-- تسجيل نتيجة: لاعب بالمباراة يسجّل وخصمه يأكد. صاحب الدوري يكدر يثبّت أي نتيجة
create or replace function public.ha_fleague_report(p_match bigint, p_home int, p_away int) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.ha_fleague_matches; l public.ha_fleagues; me uuid := auth.uid(); other uuid; nm text; st text;
begin
  select * into m from public.ha_fleague_matches where id = p_match for update;
  if not found then raise exception 'المباراة مو موجودة'; end if;
  select * into l from public.ha_fleagues where id = m.league_id;
  if l.status <> 'running' then raise exception 'الدوري مو شغّال'; end if;
  if p_home is null or p_away is null or p_home < 0 or p_away < 0 or p_home > 99 or p_away > 99 then raise exception 'النتيجة غلط'; end if;
  -- صاحب الدوري يثبّت نتائج غيره بس؛ مبارياته هو يأكدها خصمه مثل الباقين
  if me not in (m.home, m.away) then
    if me = l.owner_id then st := 'confirmed'; else raise exception 'مو مباراتك'; end if;
  elsif m.status = 'confirmed' then raise exception 'النتيجة متأكدة، اطلب من صاحب الدوري يعدّلها';
  else st := 'reported'; end if;
  update public.ha_fleague_matches set home_score = p_home, away_score = p_away, status = st, reported_by = me, updated_at = now() where id = p_match;
  select coalesce(full_name, username, '') into nm from public.profiles where id = me;
  other := case when me = m.home then m.away else m.home end;
  if st = 'reported' then
    begin insert into public.notifications(user_id, title, message, link, kind) values (other, 'أكد نتيجة المباراة ⚽', nm || ' سجّل النتيجة ' || p_home || ' - ' || p_away || ' بدوري ' || l.name, 'friend-league.html?id=' || l.id, 'league'); exception when others then null; end;
  else
    perform public.ha_fl_sys(l.id, '✅ نتيجة متأكدة: ' || p_home || ' - ' || p_away);
    perform public.ha_fl_check_done(l.id);
  end if;
  return st;
end $$;
grant execute on function public.ha_fleague_report(bigint, int, int) to authenticated;

create or replace function public.ha_fleague_confirm(p_match bigint, p_ok boolean) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.ha_fleague_matches; l public.ha_fleagues; me uuid := auth.uid();
begin
  select * into m from public.ha_fleague_matches where id = p_match for update;
  if not found or m.status <> 'reported' then raise exception 'ماكو نتيجة تنتظر تأكيد'; end if;
  if me not in (m.home, m.away) or me = m.reported_by then raise exception 'بس الخصم يأكد'; end if;
  select * into l from public.ha_fleagues where id = m.league_id;
  if p_ok then
    update public.ha_fleague_matches set status = 'confirmed', updated_at = now() where id = p_match;
    perform public.ha_fl_sys(l.id, '✅ نتيجة متأكدة: ' || m.home_score || ' - ' || m.away_score);
    perform public.ha_fl_check_done(l.id);
    return 'confirmed';
  end if;
  update public.ha_fleague_matches set status = 'disputed', updated_at = now() where id = p_match;
  begin insert into public.notifications(user_id, title, message, link, kind) values (l.owner_id, 'خلاف على نتيجة ⚠️', 'لاعبين بدوري ' || l.name || ' مختلفين على نتيجة مباراة، ثبّتها إنت', 'friend-league.html?id=' || l.id, 'league'); exception when others then null; end;
  return 'disputed';
end $$;
grant execute on function public.ha_fleague_confirm(bigint, boolean) to authenticated;

create or replace function public.ha_fleague_mine() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x order by (x.status = 'done'), x.created_at desc), '[]'::jsonb) from (
    select l.id, l.name, l.kind, l.game, public.ha_fl_game_label(l.game) as game_label, l.status, l.created_at, l.owner_id = auth.uid() as owner,
      (select count(*) from public.ha_fleague_members where league_id = l.id) as members,
      (select count(*) from public.ha_fleague_matches mm where mm.league_id = l.id and mm.status in ('pending', 'reported', 'disputed') and auth.uid() in (mm.home, mm.away)) as todo,
      (select count(*) from public.ha_fleague_matches mm where mm.league_id = l.id and mm.status = 'reported' and auth.uid() in (mm.home, mm.away) and mm.reported_by <> auth.uid()) as confirm
    from public.ha_fleagues l join public.ha_fleague_members m on m.league_id = l.id and m.user_id = auth.uid()) x;
$$;
grant execute on function public.ha_fleague_mine() to authenticated;

create or replace function public.ha_fleague_leave(p_id uuid, p_user uuid default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.ha_fleagues; u uuid := coalesce(p_user, auth.uid());
begin
  select * into l from public.ha_fleagues where id = p_id;
  if not found then return false; end if;
  if u <> auth.uid() and l.owner_id <> auth.uid() then raise exception 'Not allowed'; end if;
  if u = l.owner_id then raise exception 'صاحب الدوري ما يطلع، يكدر يحذف الدوري'; end if;
  if l.status <> 'open' then raise exception 'الدوري بادي، ما ينفع الطلوع هسه'; end if;
  delete from public.ha_fleague_members where league_id = p_id and user_id = u;
  if l.chat_id is not null then delete from public.ha_chat_members where conversation_id = l.chat_id and user_id = u; end if;
  return true;
end $$;
grant execute on function public.ha_fleague_leave(uuid, uuid) to authenticated;

create or replace function public.ha_fleague_delete(p_id uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.ha_fleagues where id = p_id and owner_id = auth.uid();
  return found;
end $$;
grant execute on function public.ha_fleague_delete(uuid) to authenticated;

commit;
notify pgrst, 'reload schema';
