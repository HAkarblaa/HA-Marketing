-- الألعاب: نتائج الجولات، المهام اليومية والعجلة، الدوري الأسبوعي، الرجوع للعبة وأخذ الفوز إذا الخصم طلع،
-- والبطولات بنظام كأس العالم (مجموعات + خروج المغلوب). ينعاد تشغيله بأمان.
begin;

create or replace function public.ha_iq_today() returns date language sql stable as $$ select (now() at time zone 'Asia/Baghdad')::date $$;
-- الأسبوع يبدي السبت
create or replace function public.ha_week_start(d date) returns date language sql immutable as $$ select d - ((extract(dow from d)::int + 1) % 7) $$;

-- ========== 1) نتائج كل جولة ==========
create table if not exists public.ha_game_results (
  id bigserial primary key,
  user_id uuid not null,
  game text not null,
  mode text not null check (mode in ('online','solo','arcade')),
  result text not null check (result in ('win','draw','loss','play')),
  opponent uuid,
  room_code text,
  day date not null default public.ha_iq_today(),
  created_at timestamptz not null default now()
);
create index if not exists ha_game_results_user_day on public.ha_game_results(user_id, day);
create index if not exists ha_game_results_day on public.ha_game_results(day);
alter table public.ha_game_results enable row level security;
drop policy if exists ha_game_results_own on public.ha_game_results;
create policy ha_game_results_own on public.ha_game_results for select to authenticated using (user_id = auth.uid());
grant select on public.ha_game_results to authenticated;

-- ========== 6) البطولات (الجداول قبل التريغر لأن التريغر يستعملها) ==========
create table if not exists public.ha_tournaments (
  id bigserial primary key,
  title text not null check (char_length(title) between 2 and 80),
  game text not null check (game in ('ludo','chess','domino','dama','xo')),
  size int not null check (size in (8,16,32)),
  status text not null default 'registering' check (status in ('registering','groups','knockout','finished','cancelled')),
  starts_at timestamptz not null,
  round_minutes int not null default 1440 check (round_minutes between 15 and 10080),
  prize text check (char_length(prize) <= 120),
  winner uuid,
  postponed boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists public.ha_tm_players (
  tid bigint not null references public.ha_tournaments(id) on delete cascade,
  user_id uuid not null,
  grp text,
  seed int,
  joined_at timestamptz not null default now(),
  primary key (tid, user_id)
);
create table if not exists public.ha_tm_matches (
  id bigserial primary key,
  tid bigint not null references public.ha_tournaments(id) on delete cascade,
  stage text not null check (stage in ('group','r16','qf','sf','third','final')),
  grp text,
  round int not null default 1,
  slot int not null default 0,
  p1 uuid, p2 uuid,
  room_code text,
  status text not null default 'pending' check (status in ('pending','ready','done')),
  winner uuid,
  is_draw boolean not null default false,
  note text,
  extended boolean not null default false,
  deadline timestamptz,
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ha_tm_matches_tid on public.ha_tm_matches(tid, stage, slot);
create index if not exists ha_tm_matches_room on public.ha_tm_matches(room_code) where room_code is not null;
alter table public.ha_tournaments enable row level security;
alter table public.ha_tm_players enable row level security;
alter table public.ha_tm_matches enable row level security;
drop policy if exists ha_tournaments_read on public.ha_tournaments;
create policy ha_tournaments_read on public.ha_tournaments for select to authenticated using (true);
drop policy if exists ha_tm_players_read on public.ha_tm_players;
create policy ha_tm_players_read on public.ha_tm_players for select to authenticated using (true);
drop policy if exists ha_tm_matches_read on public.ha_tm_matches;
create policy ha_tm_matches_read on public.ha_tm_matches for select to authenticated using (true);
grant select on public.ha_tournaments, public.ha_tm_players, public.ha_tm_matches to authenticated;

create or replace function public.ha_notify(p_user uuid, p_title text, p_msg text, p_link text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_user is null then return; end if;
  begin
    insert into public.notifications(user_id, title, message, link, kind) values (p_user, p_title, p_msg, p_link, 'games');
  exception when check_violation then
    insert into public.notifications(user_id, title, message, link) values (p_user, p_title, p_msg, p_link);
  when others then raise warning 'ha_notify: %', sqlerrm;
  end;
end $$;
revoke all on function public.ha_notify(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.ha_pname(u uuid) returns text language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(nullif(full_name, ''), username, 'لاعب') from public.profiles where id = u $$;

-- ترتيب المجموعة: نقاط، فوز، ثم أقدم تسجيل
create or replace function public.ha_tm_standings(p_tid bigint) returns table(grp text, user_id uuid, p int, w int, d int, l int, pts int, rnk int)
language sql stable security definer set search_path = public, pg_temp as $$
  with s as (
    select tp.grp, tp.user_id, tp.joined_at,
      count(m.id) filter (where m.status = 'done')::int p,
      count(m.id) filter (where m.status = 'done' and m.winner = tp.user_id)::int w,
      count(m.id) filter (where m.status = 'done' and m.is_draw)::int d,
      count(m.id) filter (where m.status = 'done' and not m.is_draw and m.winner is distinct from tp.user_id)::int l
    from public.ha_tm_players tp
    left join public.ha_tm_matches m on m.tid = tp.tid and m.stage = 'group' and tp.user_id in (m.p1, m.p2)
    where tp.tid = p_tid and tp.grp is not null
    group by tp.grp, tp.user_id, tp.joined_at)
  select grp, user_id, p, w, d, l, (w * 3 + d) pts,
    (row_number() over (partition by grp order by (w * 3 + d) desc, w desc, joined_at))::int rnk
  from s order by grp, rnk $$;

create or replace function public.ha_tm_stage_name(n int) returns text language sql immutable as $$
  select case n when 8 then 'r16' when 4 then 'qf' when 2 then 'sf' else 'final' end $$;
create or replace function public.ha_tm_stage_label(s text) returns text language sql immutable as $$
  select case s when 'group' then 'دور المجموعات' when 'r16' then 'دور الـ16' when 'qf' then 'ربع النهائي' when 'sf' then 'نصف النهائي'
    when 'third' then 'المركز الثالث' when 'final' then 'النهائي' else s end $$;

-- نبلغ لاعبي مباريات مرحلة جديدة
create or replace function public.ha_tm_notify_stage(p_tid bigint, p_stage text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m record; t record;
begin
  select * into t from public.ha_tournaments where id = p_tid;
  for m in select * from public.ha_tm_matches where tid = p_tid and stage = p_stage and status <> 'done' loop
    perform public.ha_notify(m.p1, '🏆 ' || t.title, public.ha_tm_stage_label(p_stage) || ': مباراتك ضد ' || coalesce(public.ha_pname(m.p2), '؟'), 'tournaments.html?id=' || p_tid);
    perform public.ha_notify(m.p2, '🏆 ' || t.title, public.ha_tm_stage_label(p_stage) || ': مباراتك ضد ' || coalesce(public.ha_pname(m.p1), '؟'), 'tournaments.html?id=' || p_tid);
  end loop;
end $$;

-- بدء البطولة: قرعة المجموعات ومباريات الدور الأول
create or replace function public.ha_tm_start(p_tid bigint) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare t record; n int; eff int; letters text[] := array['A','B','C','D','E','F','G','H']; g int; ps uuid[]; i int; r int;
begin
  select * into t from public.ha_tournaments where id = p_tid for update;
  if t.status <> 'registering' then return 'started'; end if;
  select count(*) into n from public.ha_tm_players where tid = p_tid;
  if n < 8 then
    if not t.postponed then
      update public.ha_tournaments set starts_at = now() + interval '1 day', postponed = true where id = p_tid;
      return 'postponed';
    end if;
    update public.ha_tournaments set status = 'cancelled' where id = p_tid;
    return 'cancelled';
  end if;
  eff := case when least(n, t.size) >= 32 then 32 when least(n, t.size) >= 16 then 16 else 8 end;
  update public.ha_tournaments set size = eff, status = 'groups', starts_at = now() where id = p_tid;
  -- أول eff مسجلين يلعبون، بترتيب عشوائي
  with chosen as (select user_id from public.ha_tm_players where tid = p_tid order by joined_at limit eff),
       shuffled as (select user_id, row_number() over (order by random()) - 1 rn from chosen)
  update public.ha_tm_players tp set grp = letters[(s.rn % (eff / 4)) + 1], seed = (s.rn / (eff / 4))::int + 1
  from shuffled s where tp.tid = p_tid and tp.user_id = s.user_id;
  for g in 1 .. eff / 4 loop
    select array_agg(user_id order by seed) into ps from public.ha_tm_players where tid = p_tid and grp = letters[g];
    -- دوري من 3 جولات: 1-2 و3-4، 1-3 و2-4، 1-4 و2-3
    insert into public.ha_tm_matches(tid, stage, grp, round, slot, p1, p2, deadline) values
      (p_tid, 'group', letters[g], 1, 1, ps[1], ps[2], now() + make_interval(mins => t.round_minutes)),
      (p_tid, 'group', letters[g], 1, 2, ps[3], ps[4], now() + make_interval(mins => t.round_minutes)),
      (p_tid, 'group', letters[g], 2, 1, ps[1], ps[3], now() + make_interval(mins => 2 * t.round_minutes)),
      (p_tid, 'group', letters[g], 2, 2, ps[2], ps[4], now() + make_interval(mins => 2 * t.round_minutes)),
      (p_tid, 'group', letters[g], 3, 1, ps[1], ps[4], now() + make_interval(mins => 3 * t.round_minutes)),
      (p_tid, 'group', letters[g], 3, 2, ps[2], ps[3], now() + make_interval(mins => 3 * t.round_minutes));
  end loop;
  perform public.ha_tm_notify_stage(p_tid, 'group');
  -- اللي ما لحكوا مكان
  for r in select 1 loop
    perform public.ha_notify(tp.user_id, '🏆 ' || t.title, 'البطولة اكتملت قبل تسجيلك، انتظر البطولة الجاية 🙏', 'tournaments.html?id=' || p_tid)
      from public.ha_tm_players tp where tp.tid = p_tid and tp.grp is null;
  end loop;
  return 'started';
end $$;

-- تقدّم البطولة لمن تخلص مرحلة
create or replace function public.ha_tm_advance(p_tid bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t record; letters text[]; ng int; i int; cur text; cnt int; nxt text; w uuid[]; l uuid[]; k int; champ uuid; second uuid; third uuid; ch uuid;
begin
  select * into t from public.ha_tournaments where id = p_tid for update;
  if t.status = 'groups' then
    if exists (select 1 from public.ha_tm_matches where tid = p_tid and stage = 'group' and status <> 'done') then return; end if;
    select array_agg(distinct grp order by grp) into letters from public.ha_tm_players where tid = p_tid and grp is not null;
    ng := array_length(letters, 1);
    cur := public.ha_tm_stage_name(ng);
    -- مثل كأس العالم: أول A ضد ثاني B ... وبالنص الثاني أول B ضد ثاني A
    for i in 0 .. ng / 2 - 1 loop
      insert into public.ha_tm_matches(tid, stage, slot, p1, p2, deadline)
        select p_tid, cur, i + 1,
          (select user_id from public.ha_tm_standings(p_tid) s where s.grp = letters[2 * i + 1] and s.rnk = 1),
          (select user_id from public.ha_tm_standings(p_tid) s where s.grp = letters[2 * i + 2] and s.rnk = 2),
          now() + make_interval(mins => t.round_minutes);
      insert into public.ha_tm_matches(tid, stage, slot, p1, p2, deadline)
        select p_tid, cur, ng / 2 + i + 1,
          (select user_id from public.ha_tm_standings(p_tid) s where s.grp = letters[2 * i + 2] and s.rnk = 1),
          (select user_id from public.ha_tm_standings(p_tid) s where s.grp = letters[2 * i + 1] and s.rnk = 2),
          now() + make_interval(mins => t.round_minutes);
    end loop;
    update public.ha_tournaments set status = 'knockout' where id = p_tid;
    perform public.ha_tm_notify_stage(p_tid, cur);
    return;
  end if;
  if t.status <> 'knockout' then return; end if;
  -- آخر مرحلة شغالة
  select stage into cur from public.ha_tm_matches where tid = p_tid and stage in ('r16','qf','sf','final')
    order by case stage when 'final' then 4 when 'sf' then 3 when 'qf' then 2 else 1 end desc limit 1;
  if cur = 'final' then
    if exists (select 1 from public.ha_tm_matches where tid = p_tid and stage in ('final','third') and status <> 'done') then return; end if;
    select winner, case when winner = p1 then p2 else p1 end into champ, second from public.ha_tm_matches where tid = p_tid and stage = 'final';
    select winner into third from public.ha_tm_matches where tid = p_tid and stage = 'third';
    update public.ha_tournaments set status = 'finished', winner = champ where id = p_tid;
    update public.profiles set points = points + 300 where id = champ;
    update public.profiles set points = points + 150 where id = second;
    update public.profiles set points = points + 75 where id = third;
    perform public.ha_notify(tp.user_id, '🏆 ' || t.title, 'البطل: ' || coalesce(public.ha_pname(champ), '؟') || ' 🥇 مبروك!', 'tournaments.html?id=' || p_tid)
      from public.ha_tm_players tp where tp.tid = p_tid and tp.grp is not null;
    begin
      select id into ch from public.ha_chat_conversations where kind = 'channel' and handle = 'ha_official';
      if ch is not null then
        insert into public.ha_chat_messages(conversation_id, sender_id, kind, body)
          values (ch, t.created_by, 'text', '🏆 انتهت بطولة «' || t.title || '»' || E'\n🥇 ' || coalesce(public.ha_pname(champ), '؟') || E'\n🥈 ' || coalesce(public.ha_pname(second), '؟') || coalesce(E'\n🥉 ' || public.ha_pname(third), ''));
      end if;
    exception when others then null;
    end;
    return;
  end if;
  if exists (select 1 from public.ha_tm_matches where tid = p_tid and stage = cur and status <> 'done') then return; end if;
  select array_agg(winner order by slot), array_agg(case when winner = p1 then p2 else p1 end order by slot) into w, l
    from public.ha_tm_matches where tid = p_tid and stage = cur;
  cnt := array_length(w, 1);
  nxt := public.ha_tm_stage_name(cnt / 2);
  for k in 1 .. cnt / 2 loop
    insert into public.ha_tm_matches(tid, stage, slot, p1, p2, deadline) values (p_tid, nxt, k, w[2 * k - 1], w[2 * k], now() + make_interval(mins => t.round_minutes));
  end loop;
  if cur = 'sf' then
    insert into public.ha_tm_matches(tid, stage, slot, p1, p2, deadline) values (p_tid, 'third', 1, l[1], l[2], now() + make_interval(mins => t.round_minutes));
    perform public.ha_tm_notify_stage(p_tid, 'third');
  end if;
  perform public.ha_tm_notify_stage(p_tid, nxt);
end $$;

-- تسجيل نتيجة مباراة
create or replace function public.ha_tm_finish_match(p_match bigint, p_winner uuid, p_draw boolean, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m record;
begin
  select * into m from public.ha_tm_matches where id = p_match for update;
  if m.id is null or m.status = 'done' then return; end if;
  if p_draw and m.stage <> 'group' then
    update public.ha_tm_matches set note = 'تعادل — العبوا جولة ثانية بنفس الغرفة' where id = p_match;
    return;
  end if;
  update public.ha_tm_matches set status = 'done', winner = case when p_draw then null else p_winner end, is_draw = coalesce(p_draw, false),
    note = coalesce(p_note, note), done_at = now() where id = p_match;
  perform public.ha_tm_advance(m.tid);
end $$;

-- لمن تخلص غرفة لعب مربوطة بمباراة بطولة
create or replace function public.ha_tm_on_room(p_game text, p_code text, p_host uuid, p_guest uuid, p_winner int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m record;
begin
  select mm.* into m from public.ha_tm_matches mm join public.ha_tournaments t on t.id = mm.tid
    where mm.room_code = upper(p_code) and t.game = p_game and mm.status <> 'done' limit 1;
  if m.id is null then return; end if;
  if not (p_host in (m.p1, m.p2) and p_guest in (m.p1, m.p2) and p_host <> p_guest) then return; end if;
  perform public.ha_tm_finish_match(m.id, case p_winner when 1 then p_host when 2 then p_guest end, coalesce(p_winner, 0) = 0, null);
end $$;

-- ========== التريغر: لمن تخلص جولة أونلاين ==========
create or replace function public.ha_rooms_on_finish() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare g text := tg_argv[0]; w int;
begin
  if new.status is distinct from 'finished' then return new; end if;
  if old.status = 'finished' and old.round_no is not distinct from new.round_no then return new; end if;
  begin
    w := coalesce(new.winner, 0);
    if new.host is not null and new.guest is not null then
      insert into public.ha_game_results(user_id, game, mode, result, opponent, room_code) values
        (new.host, g, 'online', case when w = 0 then 'draw' when w = 1 then 'win' else 'loss' end, new.guest, new.code),
        (new.guest, g, 'online', case when w = 0 then 'draw' when w = 2 then 'win' else 'loss' end, new.host, new.code);
      perform public.ha_tm_on_room(g, new.code, new.host, new.guest, w);
    end if;
  exception when others then raise warning 'ha_rooms_on_finish %: %', g, sqlerrm;
  end;
  return new;
end $$;

do $$
declare g text;
begin
  foreach g in array array['ludo','chess','domino','dama','xo'] loop
    if to_regclass('public.ha_' || g || '_rooms') is not null then
      execute format('drop trigger if exists ha_rooms_on_finish on public.%I', 'ha_' || g || '_rooms');
      execute format('create trigger ha_rooms_on_finish after update on public.%I for each row execute function public.ha_rooms_on_finish(%L)', 'ha_' || g || '_rooms', g);
    end if;
  end loop;
end $$;

-- ضد الجهاز
create or replace function public.ha_solo_on_score() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    if coalesce(new.played, 0) > coalesce(case when tg_op = 'UPDATE' then old.played end, 0) then
      insert into public.ha_game_results(user_id, game, mode, result) values (new.user_id, new.game, 'solo',
        case when coalesce(new.wins, 0) > coalesce(case when tg_op = 'UPDATE' then old.wins end, 0) then 'win'
             when coalesce(new.draws, 0) > coalesce(case when tg_op = 'UPDATE' then old.draws end, 0) then 'draw' else 'loss' end);
    end if;
  exception when others then raise warning 'ha_solo_on_score: %', sqlerrm;
  end;
  return new;
end $$;
-- باقي الألعاب (الحية، القناص...)
create or replace function public.ha_arcade_on_score() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    if coalesce(new.play_count, 0) > coalesce(case when tg_op = 'UPDATE' then old.play_count end, 0) then
      insert into public.ha_game_results(user_id, game, mode, result) values (new.user_id, new.game_key, 'arcade',
        case when coalesce(new.wins, 0) > coalesce(case when tg_op = 'UPDATE' then old.wins end, 0) then 'win' else 'play' end);
    end if;
  exception when others then raise warning 'ha_arcade_on_score: %', sqlerrm;
  end;
  return new;
end $$;
do $$
begin
  if to_regclass('public.ha_solo_scores') is not null then
    drop trigger if exists ha_solo_on_score on public.ha_solo_scores;
    create trigger ha_solo_on_score after insert or update on public.ha_solo_scores for each row execute function public.ha_solo_on_score();
  end if;
  if to_regclass('public.ha_game_scores') is not null then
    drop trigger if exists ha_arcade_on_score on public.ha_game_scores;
    create trigger ha_arcade_on_score after insert or update on public.ha_game_scores for each row execute function public.ha_arcade_on_score();
  end if;
end $$;

-- ========== 2) المهام اليومية والعجلة ==========
create table if not exists public.ha_mission_claims (
  user_id uuid not null, day date not null, mission text not null, points int not null,
  created_at timestamptz not null default now(), primary key (user_id, day, mission)
);
create table if not exists public.ha_wheel_spins (
  user_id uuid not null, day date not null, prize int not null, idx int not null,
  created_at timestamptz not null default now(), primary key (user_id, day)
);
alter table public.ha_mission_claims enable row level security;
alter table public.ha_wheel_spins enable row level security;

create or replace function public.ha_missions_today(me uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with r as (select * from public.ha_game_results where user_id = me and day = public.ha_iq_today()),
  m(id, icon, title, goal, reward, n) as (values
    ('play3', '🎮', 'العب 3 جولات (أي لعبة)', 3, 15, (select count(*) from r)::int),
    ('online2', '🌐', 'العب جولتين أونلاين', 2, 20, (select count(*) from r where mode = 'online')::int),
    ('win1', '🏅', 'اربح جولة أونلاين', 1, 25, (select count(*) from r where mode = 'online' and result = 'win')::int),
    ('win3', '🔥', 'اربح 3 جولات (أونلاين أو ضد الجهاز)', 3, 30, (select count(*) from r where result = 'win' and mode in ('online','solo'))::int))
  select jsonb_agg(jsonb_build_object('id', m.id, 'icon', m.icon, 'title', m.title, 'goal', m.goal, 'reward', m.reward,
    'progress', least(m.n, m.goal), 'claimed', exists (select 1 from public.ha_mission_claims c where c.user_id = me and c.day = public.ha_iq_today() and c.mission = m.id)))
  from m $$;

create or replace function public.ha_wheel_prizes() returns int[] language sql immutable as $$ select array[5,10,15,20,30,50,100,10] $$;

create or replace function public.ha_daily_state() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); s record;
begin
  if me is null then return null; end if;
  select * into s from public.ha_wheel_spins where user_id = me and day = public.ha_iq_today();
  return jsonb_build_object('missions', public.ha_missions_today(me), 'wheel', public.ha_wheel_prizes(),
    'spun', s.user_id is not null, 'spin_prize', s.prize, 'spin_idx', s.idx,
    'points', (select points from public.profiles where id = me),
    'today', jsonb_build_object('played', (select count(*) from public.ha_game_results where user_id = me and day = public.ha_iq_today()),
      'wins', (select count(*) from public.ha_game_results where user_id = me and day = public.ha_iq_today() and result = 'win')));
end $$;

create or replace function public.ha_mission_claim(p_id text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); m jsonb;
begin
  if me is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  select x into m from jsonb_array_elements(public.ha_missions_today(me)) x where x->>'id' = p_id;
  if m is null then raise exception 'مهمة غير معروفة'; end if;
  if (m->>'claimed')::boolean then raise exception 'أخذت الجائزة'; end if;
  if (m->>'progress')::int < (m->>'goal')::int then raise exception 'بعدك ما خلصت المهمة'; end if;
  insert into public.ha_mission_claims(user_id, day, mission, points) values (me, public.ha_iq_today(), p_id, (m->>'reward')::int);
  update public.profiles set points = points + (m->>'reward')::int where id = me;
  return public.ha_daily_state();
end $$;

create or replace function public.ha_wheel_spin() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); p int[] := public.ha_wheel_prizes(); wts int[] := array[24,20,16,12,9,5,2,12]; tot int; x int; k int; pick int := 1; acc int := 0;
begin
  if me is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  if exists (select 1 from public.ha_wheel_spins where user_id = me and day = public.ha_iq_today()) then raise exception 'لفّيت العجلة اليوم، ارجع باچر 🎡'; end if;
  select sum(v) into tot from unnest(wts) v;
  x := floor(random() * tot)::int;
  for k in 1 .. array_length(wts, 1) loop
    acc := acc + wts[k];
    if x < acc then pick := k; exit; end if;
  end loop;
  insert into public.ha_wheel_spins(user_id, day, prize, idx) values (me, public.ha_iq_today(), p[pick], pick - 1);
  update public.profiles set points = points + p[pick] where id = me;
  return jsonb_build_object('prize', p[pick], 'idx', pick - 1, 'points', (select points from public.profiles where id = me));
end $$;

-- ========== 3) الدوري الأسبوعي ==========
create table if not exists public.ha_league_awards (
  week date not null, rnk int not null, user_id uuid not null, pts int not null, points int not null,
  created_at timestamptz not null default now(), primary key (week, rnk)
);
alter table public.ha_league_awards enable row level security;
drop policy if exists ha_league_awards_read on public.ha_league_awards;
create policy ha_league_awards_read on public.ha_league_awards for select to authenticated using (true);
grant select on public.ha_league_awards to authenticated;

-- فوز أونلاين 3، تعادل 1، فوز ضد الجهاز 1
create or replace function public.ha_league_rows(p_week date) returns table(user_id uuid, pts int, w int, d int, l int, rnk int)
language sql stable security definer set search_path = public, pg_temp as $$
  with s as (
    select r.user_id,
      sum(case when r.mode = 'online' and r.result = 'win' then 3 when r.mode = 'online' and r.result = 'draw' then 1 when r.mode = 'solo' and r.result = 'win' then 1 else 0 end)::int pts,
      count(*) filter (where r.result = 'win' and r.mode = 'online')::int w,
      count(*) filter (where r.result = 'draw' and r.mode = 'online')::int d,
      count(*) filter (where r.result = 'loss' and r.mode = 'online')::int l,
      max(r.created_at) last_at
    from public.ha_game_results r where r.day >= p_week and r.day < p_week + 7 group by r.user_id)
  select user_id, pts, w, d, l, (row_number() over (order by pts desc, w desc, last_at))::int rnk from s where pts > 0 $$;

create or replace function public.ha_league(p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); wk date := public.ha_week_start(public.ha_iq_today()) - 7 * greatest(0, least(p_offset, 8));
begin
  return jsonb_build_object('week', wk, 'ends_at', ((wk + 7)::timestamp at time zone 'Asia/Baghdad'),
    'top', (select coalesce(jsonb_agg(jsonb_build_object('rnk', l.rnk, 'pts', l.pts, 'w', l.w, 'd', l.d, 'l', l.l, 'p', public.ha_chat_profile(l.user_id)) order by l.rnk), '[]')
      from public.ha_league_rows(wk) l where l.rnk <= 50),
    'me', (select jsonb_build_object('rnk', l.rnk, 'pts', l.pts, 'w', l.w, 'd', l.d, 'l', l.l) from public.ha_league_rows(wk) l where l.user_id = me),
    'champions', (select coalesce(jsonb_agg(jsonb_build_object('rnk', a.rnk, 'pts', a.pts, 'points', a.points, 'p', public.ha_chat_profile(a.user_id)) order by a.rnk), '[]')
      from public.ha_league_awards a where a.week = public.ha_week_start(public.ha_iq_today()) - 7 and a.rnk > 0));
end $$;

create or replace function public.ha_league_award_due() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare wk date := public.ha_week_start(public.ha_iq_today()) - 7; r record; prize int;
begin
  if exists (select 1 from public.ha_league_awards where week = wk) then return; end if;
  for r in select * from public.ha_league_rows(wk) where rnk <= 3 order by rnk loop
    prize := (array[100, 60, 30])[r.rnk];
    insert into public.ha_league_awards(week, rnk, user_id, pts, points) values (wk, r.rnk, r.user_id, r.pts, prize) on conflict do nothing;
    update public.profiles set points = points + prize where id = r.user_id;
    perform public.ha_notify(r.user_id, (array['🥇','🥈','🥉'])[r.rnk] || ' بطل الدوري الأسبوعي!', 'طلعت المركز ' || r.rnk || ' بدوري الألعاب، وأخذت ' || prize || ' نقطة ⭐', 'games-league.html');
  end loop;
  -- علامة حتى ما نعيد الفحص كل دقيقة إذا ماكو أحد لعب
  if not exists (select 1 from public.ha_league_awards where week = wk) then
    insert into public.ha_league_awards(week, rnk, user_id, pts, points) values (wk, 0, '00000000-0000-0000-0000-000000000000', 0, 0) on conflict do nothing;
  end if;
end $$;
revoke all on function public.ha_league_award_due() from public, anon, authenticated;

-- ========== 4) الحضور، الرجوع للعبة، وأخذ الفوز ==========
create table if not exists public.ha_game_presence (
  game text not null, code text not null, user_id uuid not null, seen timestamptz not null default now(),
  primary key (game, code, user_id)
);
alter table public.ha_game_presence enable row level security;

create or replace function public.ha_room_get(p_game text, p_code text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare j jsonb;
begin
  if p_game not in ('ludo','chess','domino','dama','xo') or to_regclass('public.ha_' || p_game || '_rooms') is null then return null; end if;
  execute format('select to_jsonb(r) - ''state'' - ''hand1'' - ''hand2'' - ''stock'' from public.%I r where code = $1', 'ha_' || p_game || '_rooms') into j using upper(p_code);
  return j;
end $$;
revoke all on function public.ha_room_get(text, text) from public, anon, authenticated;

create or replace function public.ha_game_ping(p_game text, p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); r jsonb; seat int; opp uuid; os timestamptz;
begin
  if me is null then return null; end if;
  r := public.ha_room_get(p_game, p_code);
  if r is null then return null; end if;
  seat := case when (r->>'host')::uuid = me then 1 when (r->>'guest')::uuid = me then 2 end;
  if seat is null then return null; end if;
  insert into public.ha_game_presence(game, code, user_id, seen) values (p_game, upper(p_code), me, now())
    on conflict (game, code, user_id) do update set seen = now();
  opp := case seat when 1 then (r->>'guest')::uuid else (r->>'host')::uuid end;
  select seen into os from public.ha_game_presence where game = p_game and code = upper(p_code) and user_id = opp;
  return jsonb_build_object('status', r->>'status', 'seat', seat, 'turn', (r->>'turn')::int,
    'opp_seen', case when os is null then null else extract(epoch from now() - os)::int end);
end $$;

create or replace function public.ha_game_claim(p_game text, p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); r jsonb; seat int; opp uuid; os timestamptz; ms timestamptz; tbl text := 'ha_' || p_game || '_rooms';
begin
  if me is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  r := public.ha_room_get(p_game, p_code);
  if r is null then raise exception 'الغرفة مو موجودة'; end if;
  if r->>'status' <> 'playing' then raise exception 'الجولة مو شغّالة'; end if;
  seat := case when (r->>'host')::uuid = me then 1 when (r->>'guest')::uuid = me then 2 end;
  if seat is null then raise exception 'مو لاعب بهاي الغرفة' using errcode = '42501'; end if;
  opp := case seat when 1 then (r->>'guest')::uuid else (r->>'host')::uuid end;
  select seen into ms from public.ha_game_presence where game = p_game and code = upper(p_code) and user_id = me;
  select seen into os from public.ha_game_presence where game = p_game and code = upper(p_code) and user_id = opp;
  if ms is null or ms < now() - interval '40 seconds' then raise exception 'لازم تكون داخل اللعبة'; end if;
  if os is not null and os > now() - interval '90 seconds' then raise exception 'الخصم بعده موجود'; end if;
  if os is null and (r->>'created_at')::timestamptz > now() - interval '10 minutes' then raise exception 'انتظر شوية، يمكن الخصم بعده يدخل'; end if;
  if p_game = 'ludo' then
    execute format('update public.%I set status = ''finished'', winner = $2, revision = revision + 1,
      state = case when state is null then state else jsonb_set(jsonb_set(state, ''{status}'', ''"finished"''), ''{winner}'', to_jsonb($2)) end
      where code = $1 and status = ''playing''', tbl) using upper(p_code), seat;
  else
    execute format('update public.%I set status = ''finished'', winner = $2, revision = revision + 1 where code = $1 and status = ''playing''', tbl) using upper(p_code), seat;
  end if;
  begin
    insert into public.ha_game_ticks(id) values (p_game || ':' || upper(p_code)) on conflict (id) do update set id = excluded.id;
  exception when others then null;
  end;
  return jsonb_build_object('ok', true, 'winner', seat);
end $$;

-- عندك لعبة ما خلصت؟
create or replace function public.ha_my_active_game() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); g text; j jsonb; best jsonb;
begin
  if me is null then return null; end if;
  foreach g in array array['ludo','chess','domino','dama','xo'] loop
    if to_regclass('public.ha_' || g || '_rooms') is null then continue; end if;
    execute format('select jsonb_build_object(''game'', %L, ''code'', code, ''status'', status, ''created_at'', created_at,
        ''opponent'', case when host = $1 then guest_name else host_name end)
      from public.%I where (host = $1 or guest = $1) and status = ''playing'' and created_at > now() - interval ''6 hours''
      order by created_at desc limit 1', g, 'ha_' || g || '_rooms') into j using me;
    if j is not null and (best is null or (j->>'created_at')::timestamptz > (best->>'created_at')::timestamptz) then best := j; end if;
  end loop;
  return best;
end $$;

-- ========== 5) دوال البطولات للتطبيق ==========
create or replace function public.ha_tm_list() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'game', t.game, 'size', t.size, 'status', t.status,
    'starts_at', t.starts_at, 'round_minutes', t.round_minutes, 'prize', t.prize,
    'players', (select count(*) from public.ha_tm_players p where p.tid = t.id),
    'joined', exists (select 1 from public.ha_tm_players p where p.tid = t.id and p.user_id = auth.uid()),
    'winner', case when t.winner is not null then public.ha_chat_profile(t.winner) end)
    order by case t.status when 'groups' then 0 when 'knockout' then 0 when 'registering' then 1 when 'finished' then 2 else 3 end, t.starts_at desc), '[]')
  from (select * from public.ha_tournaments where status <> 'cancelled' or created_at > now() - interval '3 days' order by starts_at desc limit 40) t $$;

create or replace function public.ha_tm_get(p_id bigint) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    't', (select jsonb_build_object('id', t.id, 'title', t.title, 'game', t.game, 'size', t.size, 'status', t.status, 'starts_at', t.starts_at,
      'round_minutes', t.round_minutes, 'prize', t.prize, 'winner', t.winner) from public.ha_tournaments t where t.id = p_id),
    'players', (select coalesce(jsonb_object_agg(x.user_id, jsonb_build_object('name', coalesce(nullif(pr.full_name, ''), pr.username, 'لاعب'),
      'avatar', pr.avatar_url, 'grp', x.grp)), '{}') from public.ha_tm_players x left join public.profiles pr on pr.id = x.user_id where x.tid = p_id),
    'count', (select count(*) from public.ha_tm_players where tid = p_id),
    'joined', exists (select 1 from public.ha_tm_players where tid = p_id and user_id = auth.uid()),
    'standings', (select coalesce(jsonb_agg(to_jsonb(s) order by s.grp, s.rnk), '[]') from public.ha_tm_standings(p_id) s),
    'matches', (select coalesce(jsonb_agg(to_jsonb(m) - 'created_at' order by m.stage, m.round, m.slot), '[]') from public.ha_tm_matches m where m.tid = p_id),
    'me', auth.uid()) $$;

create or replace function public.ha_tm_join(p_id bigint, p_join boolean default true) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); t record; n int;
begin
  if me is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  select * into t from public.ha_tournaments where id = p_id for update;
  if t.id is null then raise exception 'البطولة مو موجودة'; end if;
  if t.status <> 'registering' then raise exception 'التسجيل مسكّر'; end if;
  if p_join then
    select count(*) into n from public.ha_tm_players where tid = p_id;
    if n >= t.size then raise exception 'البطولة اكتملت'; end if;
    insert into public.ha_tm_players(tid, user_id) values (p_id, me) on conflict do nothing;
    if n + 1 >= t.size and t.starts_at > now() + interval '10 minutes' then
      -- اكتملت: نبدي بعد 10 دقايق
      update public.ha_tournaments set starts_at = now() + interval '10 minutes' where id = p_id;
    end if;
  else
    delete from public.ha_tm_players where tid = p_id and user_id = me;
  end if;
  return public.ha_tm_get(p_id);
end $$;

-- اللاعب سوّى غرفة لمباراته
create or replace function public.ha_tm_set_room(p_match bigint, p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); m record; t record; r jsonb; opp uuid;
begin
  select * into m from public.ha_tm_matches where id = p_match for update;
  if m.id is null or me not in (m.p1, m.p2) then raise exception 'مو مباراتك' using errcode = '42501'; end if;
  if m.status = 'done' then raise exception 'المباراة خلصت'; end if;
  select * into t from public.ha_tournaments where id = m.tid;
  r := public.ha_room_get(t.game, p_code);
  if r is null or (r->>'host')::uuid <> me then raise exception 'الغرفة مو صحيحة'; end if;
  if m.room_code is not null and m.room_code <> upper(p_code) then
    -- الغرفة القديمة إذا انسدّت نبدلها
    if coalesce(public.ha_room_get(t.game, m.room_code)->>'status', 'closed') not in ('closed','finished') then raise exception 'إلها غرفة: %', m.room_code; end if;
  end if;
  update public.ha_tm_matches set room_code = upper(p_code), status = 'ready' where id = p_match;
  opp := case when me = m.p1 then m.p2 else m.p1 end;
  perform public.ha_notify(opp, '🏆 ' || t.title, 'خصمك ' || coalesce(public.ha_pname(me), '') || ' ينتظرك بالغرفة! ادخل والعب مباراتك', 'tournaments.html?id=' || t.id || '&play=' || p_match);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.ha_tm_my_match(p_match bigint) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); m record; t record; rs text; rh boolean;
begin
  select * into m from public.ha_tm_matches where id = p_match;
  if m.id is null or me not in (m.p1, m.p2) then return null; end if;
  select * into t from public.ha_tournaments where id = m.tid;
  if m.room_code is not null then rs := public.ha_room_get(t.game, m.room_code)->>'status'; rh := (public.ha_room_get(t.game, m.room_code)->>'host')::uuid = me; end if;
  return jsonb_build_object('id', m.id, 'tid', m.tid, 'game', t.game, 'stage', m.stage, 'status', m.status, 'room_code', m.room_code, 'room_status', rs, 'room_host_me', coalesce(rh, false),
    'opponent', public.ha_pname(case when me = m.p1 then m.p2 else m.p1 end), 'deadline', m.deadline, 'title', t.title);
end $$;

-- الإدارة
create or replace function public.ha_tm_create(p_title text, p_game text, p_size int, p_starts timestamptz, p_round_minutes int, p_prize text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare id_ bigint;
begin
  if not public.ha_is_admin() then raise exception 'للإدارة بس' using errcode = '42501'; end if;
  insert into public.ha_tournaments(title, game, size, starts_at, round_minutes, prize) values (trim(p_title), p_game, p_size, p_starts, p_round_minutes, nullif(trim(p_prize), ''))
    returning id into id_;
  return id_;
end $$;

create or replace function public.ha_tm_admin(p_id bigint, p_action text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.ha_is_admin() then raise exception 'للإدارة بس' using errcode = '42501'; end if;
  if p_action = 'start' then
    update public.ha_tournaments set postponed = true where id = p_id;
    return public.ha_tm_start(p_id);
  elsif p_action = 'cancel' then
    update public.ha_tournaments set status = 'cancelled' where id = p_id and status <> 'finished'; return 'cancelled';
  elsif p_action = 'delete' then
    delete from public.ha_tournaments where id = p_id; return 'deleted';
  end if;
  raise exception 'إجراء غير معروف';
end $$;

create or replace function public.ha_tm_set_result(p_match bigint, p_winner uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.ha_is_admin() then raise exception 'للإدارة بس' using errcode = '42501'; end if;
  perform public.ha_tm_finish_match(p_match, p_winner, p_winner is null, 'نتيجة من الإدارة');
end $$;

-- كل دقيقة: بدء البطولات، والمباريات اللي فات وقتها
create or replace function public.ha_tm_tick() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t record; m record; tg text; rs jsonb; hp timestamptz; gp timestamptz;
begin
  for t in select id from public.ha_tournaments where status = 'registering' and starts_at <= now() loop
    perform public.ha_tm_start(t.id);
  end loop;
  for m in select mm.*, tt.game from public.ha_tm_matches mm join public.ha_tournaments tt on tt.id = mm.tid
    where mm.status <> 'done' and mm.deadline < now() and tt.status in ('groups','knockout') order by mm.deadline limit 50 loop
    rs := case when m.room_code is not null then public.ha_room_get(m.game, m.room_code) end;
    if rs is not null and rs->>'status' = 'playing' and not m.extended then
      update public.ha_tm_matches set deadline = now() + interval '20 minutes', extended = true, note = 'تمديد 20 دقيقة لأن المباراة شغّالة' where id = m.id;
      continue;
    end if;
    if rs is not null and rs->>'status' = 'playing' then
      -- بعد التمديد: الفوز للي بعده موجود
      select seen into hp from public.ha_game_presence where game = m.game and code = m.room_code and user_id = (rs->>'host')::uuid;
      select seen into gp from public.ha_game_presence where game = m.game and code = m.room_code and user_id = (rs->>'guest')::uuid;
      if coalesce(hp, 'epoch') >= coalesce(gp, 'epoch') then
        perform public.ha_tm_finish_match(m.id, (rs->>'host')::uuid, false, 'انتهى الوقت');
      else
        perform public.ha_tm_finish_match(m.id, (rs->>'guest')::uuid, false, 'انتهى الوقت');
      end if;
    elsif rs is not null and (rs->>'host')::uuid in (m.p1, m.p2) and rs->>'guest' is null then
      -- واحد سوّى الغرفة والثاني ما دخل
      perform public.ha_tm_finish_match(m.id, (rs->>'host')::uuid, false, 'فوز إداري: الخصم ما حضر');
    elsif m.stage = 'group' then
      perform public.ha_tm_finish_match(m.id, null, false, 'ما لعبوا: خسارة للاثنين');
      update public.ha_tm_matches set is_draw = false, winner = null where id = m.id;
      perform public.ha_tm_advance(m.tid);
    else
      -- خروج المغلوب بدون مباراة: يتأهل صاحب الترتيب الأعلى (أول المجموعة)
      perform public.ha_tm_finish_match(m.id, m.p1, false, 'ما لعبوا: تأهل الأعلى ترتيباً');
    end if;
  end loop;
end $$;
revoke all on function public.ha_tm_tick() from public, anon, authenticated;

-- التك الموحّد (كل دقيقة من خادم الـ API)
create or replace function public.ha_tick() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin perform public.ha_broadcast_due(); exception when undefined_function then null; when others then raise warning 'tick broadcast: %', sqlerrm; end;
  begin perform public.ha_study_reminders_due(); exception when undefined_function then null; when others then raise warning 'tick study: %', sqlerrm; end;
  begin perform public.ha_tm_tick(); exception when others then raise warning 'tick tournaments: %', sqlerrm; end;
  begin perform public.ha_league_award_due(); exception when others then raise warning 'tick league: %', sqlerrm; end;
  delete from public.ha_game_presence where seen < now() - interval '1 day';
end $$;
revoke all on function public.ha_tick() from public, anon, authenticated;

revoke all on function public.ha_tm_start(bigint), public.ha_tm_advance(bigint), public.ha_tm_finish_match(bigint, uuid, boolean, text),
  public.ha_tm_on_room(text, text, uuid, uuid, int), public.ha_tm_notify_stage(bigint, text), public.ha_missions_today(uuid) from public, anon, authenticated;
grant execute on function public.ha_daily_state(), public.ha_mission_claim(text), public.ha_wheel_spin(), public.ha_league(int),
  public.ha_game_ping(text, text), public.ha_game_claim(text, text), public.ha_my_active_game(),
  public.ha_tm_list(), public.ha_tm_get(bigint), public.ha_tm_join(bigint, boolean), public.ha_tm_set_room(bigint, text), public.ha_tm_my_match(bigint),
  public.ha_tm_create(text, text, int, timestamptz, int, text), public.ha_tm_admin(bigint, text), public.ha_tm_set_result(bigint, uuid) to authenticated;
revoke execute on function public.ha_daily_state(), public.ha_mission_claim(text), public.ha_wheel_spin(), public.ha_game_ping(text, text), public.ha_game_claim(text, text),
  public.ha_my_active_game(), public.ha_tm_join(bigint, boolean), public.ha_tm_set_room(bigint, text), public.ha_tm_create(text, text, int, timestamptz, int, text),
  public.ha_tm_admin(bigint, text), public.ha_tm_set_result(bigint, uuid) from anon;

notify pgrst, 'reload schema';
commit;
