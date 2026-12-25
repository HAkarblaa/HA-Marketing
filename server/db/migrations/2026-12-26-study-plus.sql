-- الدراسة: حد يومي للذكاء الاصطناعي، بطاقات الحفظ، مؤقت الدراسة والسلسلة، عدّاد الوزاري،
-- بنك الأسئلة الوزارية التفاعلي، والتذكير اليومي. ينعاد تشغيله بأمان.
begin;

-- وقت العراق
create or replace function public.ha_iq_now() returns timestamp language sql stable as $$ select now() at time zone 'Asia/Baghdad' $$;
create or replace function public.ha_iq_today() returns date language sql stable as $$ select (now() at time zone 'Asia/Baghdad')::date $$;

-- ========== 1) حد يومي لطلبات الذكاء الاصطناعي ==========
create table if not exists public.ha_ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  n int not null default 0,
  primary key (user_id, day)
);
alter table public.ha_ai_usage enable row level security;

create or replace function public.ha_ai_take() returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); got int;
begin
  if me is null then return false; end if;
  if public.ha_is_admin() then return true; end if;
  insert into public.ha_ai_usage(user_id, day, n) values (me, public.ha_iq_today(), 0) on conflict do nothing;
  update public.ha_ai_usage set n = n + 1 where user_id = me and day = public.ha_iq_today() and n < 30 returning n into got;
  return got is not null;
end $$;
revoke all on function public.ha_ai_take() from public, anon;
grant execute on function public.ha_ai_take() to authenticated;

-- ========== 2) بطاقات الحفظ ==========
create table if not exists public.ha_flash_decks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  subject text check (char_length(subject) <= 60),
  created_at timestamptz not null default now()
);
create table if not exists public.ha_flash_cards (
  id bigserial primary key,
  deck_id uuid not null references public.ha_flash_decks(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  front text not null check (char_length(front) between 1 and 600),
  back text not null check (char_length(back) between 1 and 1500),
  box int not null default 1 check (box between 1 and 5),
  due_on date not null default public.ha_iq_today(),
  created_at timestamptz not null default now()
);
create index if not exists ha_flash_cards_deck on public.ha_flash_cards(deck_id, due_on);
alter table public.ha_flash_decks enable row level security;
alter table public.ha_flash_cards enable row level security;
drop policy if exists ha_flash_decks_own on public.ha_flash_decks;
create policy ha_flash_decks_own on public.ha_flash_decks for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists ha_flash_cards_own on public.ha_flash_cards;
create policy ha_flash_cards_own on public.ha_flash_cards for all to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.ha_flash_decks d where d.id = deck_id and d.user_id = auth.uid()));
grant select, insert, update, delete on public.ha_flash_decks, public.ha_flash_cards to authenticated;
grant usage on sequence public.ha_flash_cards_id_seq to authenticated;

-- مراجعة بطاقة: عرفتها = الصندوق اللي بعده (مراجعة أبعد)، ما عرفتها = ترجع للأول
create or replace function public.ha_flash_review(p_card bigint, p_knew boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c record; nb int;
begin
  select * into c from public.ha_flash_cards where id = p_card and user_id = me;
  if c.id is null then raise exception 'البطاقة مو موجودة'; end if;
  nb := case when p_knew then least(5, c.box + 1) else 1 end;
  update public.ha_flash_cards set box = nb,
    due_on = public.ha_iq_today() + (array[0,1,3,7,15])[nb] where id = p_card;
  perform public.ha_points_add(me, 'flash', 1, 20);
  return jsonb_build_object('box', nb);
end $$;
revoke all on function public.ha_flash_review(bigint, boolean) from public, anon;
grant execute on function public.ha_flash_review(bigint, boolean) to authenticated;

-- ========== 3) مؤقت الدراسة والسلسلة ==========
create table if not exists public.ha_study_sessions (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  minutes int not null check (minutes between 1 and 180),
  subject text check (char_length(subject) <= 60),
  day date not null default public.ha_iq_today(),
  created_at timestamptz not null default now()
);
create index if not exists ha_study_sessions_user_day on public.ha_study_sessions(user_id, day);
alter table public.ha_study_sessions enable row level security;
drop policy if exists ha_study_sessions_own on public.ha_study_sessions;
create policy ha_study_sessions_own on public.ha_study_sessions for select to authenticated using (user_id = auth.uid());
grant select on public.ha_study_sessions to authenticated;

create or replace function public.ha_study_stats() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); t date := public.ha_iq_today(); d date; streak int := 0;
begin
  if me is null then return null; end if;
  -- السلسلة: أيام متتالية بيها دراسة، تنتهي اليوم أو البارحة
  d := case when exists (select 1 from public.ha_study_sessions where user_id = me and day = t) then t else t - 1 end;
  while exists (select 1 from public.ha_study_sessions where user_id = me and day = d) loop
    streak := streak + 1; d := d - 1;
  end loop;
  return jsonb_build_object(
    'today', (select coalesce(sum(minutes), 0) from public.ha_study_sessions where user_id = me and day = t),
    'week', (select coalesce(sum(minutes), 0) from public.ha_study_sessions where user_id = me and day > t - 7),
    'total', (select coalesce(sum(minutes), 0) from public.ha_study_sessions where user_id = me),
    'streak', streak,
    'studied_today', exists (select 1 from public.ha_study_sessions where user_id = me and day = t),
    'points', (select points from public.profiles where id = me),
    'days', (select jsonb_agg(jsonb_build_object('day', g::date,
        'minutes', (select coalesce(sum(minutes), 0) from public.ha_study_sessions s where s.user_id = me and s.day = g::date)) order by g)
      from generate_series(t - 6, t, interval '1 day') g));
end $$;
revoke all on function public.ha_study_stats() from public, anon;
grant execute on function public.ha_study_stats() to authenticated;

create or replace function public.ha_study_log(p_minutes int, p_subject text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); today_m int;
begin
  if me is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  if p_minutes is null or p_minutes < 1 or p_minutes > 180 then raise exception 'مدة غير صحيحة'; end if;
  select coalesce(sum(minutes), 0) into today_m from public.ha_study_sessions where user_id = me and day = public.ha_iq_today();
  if today_m + p_minutes > 720 then raise exception 'وصلت حد اليوم (12 ساعة)'; end if;
  -- ما نقبل جلستين أسرع من مدتهن
  if exists (select 1 from public.ha_study_sessions where user_id = me and created_at > now() - make_interval(mins => greatest(p_minutes - 1, 0))) and p_minutes > 1 then
    raise exception 'استنى تخلص الجلسة';
  end if;
  insert into public.ha_study_sessions(user_id, minutes, subject) values (me, p_minutes, nullif(trim(p_subject), ''));
  perform public.ha_points_add(me, 'study', greatest(1, p_minutes / 5), 60);
  return public.ha_study_stats();
end $$;
revoke all on function public.ha_study_log(int, text) from public, anon;
grant execute on function public.ha_study_log(int, text) to authenticated;

-- ========== 4) إعدادات الدراسة (مواعيد الوزاري) ==========
create table if not exists public.ha_study_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.ha_study_settings enable row level security;
drop policy if exists ha_study_settings_read on public.ha_study_settings;
create policy ha_study_settings_read on public.ha_study_settings for select to anon, authenticated using (true);
drop policy if exists ha_study_settings_admin on public.ha_study_settings;
create policy ha_study_settings_admin on public.ha_study_settings for all to authenticated using (public.ha_is_admin()) with check (public.ha_is_admin());
grant select on public.ha_study_settings to anon, authenticated;
grant insert, update, delete on public.ha_study_settings to authenticated;
-- مواعيد تقريبية، الإدارة تعدلها من صفحة admin-study-plus.html
insert into public.ha_study_settings(key, value) values ('exam_dates',
  '[{"label":"السادس الإعدادي","date":"2027-06-12"},{"label":"الثالث المتوسط","date":"2027-05-29"}]'::jsonb)
  on conflict (key) do nothing;

-- ========== 5) بنك الأسئلة الوزارية التفاعلي ==========
create table if not exists public.ha_quiz_questions (
  id bigserial primary key,
  grade text not null check (char_length(grade) between 1 and 60),
  subject text not null check (char_length(subject) between 1 and 60),
  year int check (year between 1990 and 2100),
  round text check (char_length(round) <= 40),
  question text not null check (char_length(question) between 1 and 2000),
  choices jsonb not null check (jsonb_typeof(choices) = 'array' and jsonb_array_length(choices) between 2 and 6),
  answer int not null check (answer >= 0),
  explanation text check (char_length(explanation) <= 2000),
  is_active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists ha_quiz_questions_pick on public.ha_quiz_questions(grade, subject) where is_active;
alter table public.ha_quiz_questions enable row level security;
drop policy if exists ha_quiz_read on public.ha_quiz_questions;
create policy ha_quiz_read on public.ha_quiz_questions for select to authenticated using (is_active or public.ha_is_admin());
drop policy if exists ha_quiz_admin on public.ha_quiz_questions;
create policy ha_quiz_admin on public.ha_quiz_questions for all to authenticated using (public.ha_is_admin()) with check (public.ha_is_admin());
grant select, insert, update, delete on public.ha_quiz_questions to authenticated;
grant usage on sequence public.ha_quiz_questions_id_seq to authenticated;

create table if not exists public.ha_quiz_attempts (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  grade text, subject text,
  total int not null, correct int not null,
  created_at timestamptz not null default now()
);
alter table public.ha_quiz_attempts enable row level security;
drop policy if exists ha_quiz_attempts_own on public.ha_quiz_attempts;
create policy ha_quiz_attempts_own on public.ha_quiz_attempts for select to authenticated using (user_id = auth.uid());
grant select on public.ha_quiz_attempts to authenticated;

-- المواد المتوفرة وعدد أسئلتها
create or replace function public.ha_quiz_catalog() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('grade', grade, 'subject', subject, 'n', n) order by grade, subject), '[]')
  from (select grade, subject, count(*) n from public.ha_quiz_questions where is_active group by grade, subject) x $$;
revoke all on function public.ha_quiz_catalog() from public, anon;
grant execute on function public.ha_quiz_catalog() to authenticated;

create or replace function public.ha_quiz_submit(p_grade text, p_subject text, p_total int, p_correct int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'سجّل دخول' using errcode = '42501'; end if;
  if p_total < 1 or p_total > 100 or p_correct < 0 or p_correct > p_total then raise exception 'نتيجة غير صحيحة'; end if;
  insert into public.ha_quiz_attempts(user_id, grade, subject, total, correct) values (me, p_grade, p_subject, p_total, p_correct);
  perform public.ha_points_add(me, 'quiz', p_correct, 30);
  return jsonb_build_object('best', (select max(round(100.0 * correct / total)) from public.ha_quiz_attempts where user_id = me and grade = p_grade and subject = p_subject),
    'tries', (select count(*) from public.ha_quiz_attempts where user_id = me and grade = p_grade and subject = p_subject));
end $$;
revoke all on function public.ha_quiz_submit(text, text, int, int) from public, anon;
grant execute on function public.ha_quiz_submit(text, text, int, int) to authenticated;

-- ========== 6) التذكير اليومي ==========
create table if not exists public.ha_study_reminders (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  at_time time not null default '19:00',
  days int[] not null default '{0,1,2,3,4,5,6}',   -- 0 = الأحد
  enabled boolean not null default true,
  last_sent date,
  updated_at timestamptz not null default now()
);
alter table public.ha_study_reminders enable row level security;
drop policy if exists ha_study_reminders_own on public.ha_study_reminders;
create policy ha_study_reminders_own on public.ha_study_reminders for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.ha_study_reminders to authenticated;

create or replace function public.ha_study_reminders_due() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; n int := 0; lt timestamp := public.ha_iq_now(); studied boolean; st int;
begin
  for r in select * from public.ha_study_reminders
    where enabled and at_time <= lt::time and lt::time - at_time < interval '2 hours'
      and (last_sent is distinct from lt::date) and extract(dow from lt)::int = any(days)
    order by at_time limit 500 for update skip locked loop
    update public.ha_study_reminders set last_sent = lt::date where user_id = r.user_id;
    studied := exists (select 1 from public.ha_study_sessions where user_id = r.user_id and day = lt::date);
    if studied then continue; end if;   -- درس اليوم، ما نزعجه
    st := 0;
    while exists (select 1 from public.ha_study_sessions where user_id = r.user_id and day = lt::date - 1 - st) loop st := st + 1; end loop;
    begin
      insert into public.notifications(user_id, title, message, link, kind)
        values (r.user_id, '📚 وكت الدراسة',
          case when st > 0 then 'لا تقطع سلسلتك 🔥 ' || st || ' يوم! خلي 25 دقيقة دراسة هسه' else 'يلا 25 دقيقة دراسة وتاخذ نقاط ⭐' end,
          'study-focus.html', 'study');
      n := n + 1;
    exception when check_violation then
      insert into public.notifications(user_id, title, message, link)
        values (r.user_id, '📚 وكت الدراسة', 'يلا 25 دقيقة دراسة وتاخذ نقاط ⭐', 'study-focus.html');
      n := n + 1;
    when others then raise warning 'study reminder failed: %', sqlerrm;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.ha_study_reminders_due() from public, anon, authenticated;

-- يشتغل كل دقيقة من خادم الـ API: الإشعارات المجدولة + تذكير الدراسة
create or replace function public.ha_tick() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin perform public.ha_broadcast_due(); exception when undefined_function then null; end;
  perform public.ha_study_reminders_due();
end $$;
revoke all on function public.ha_tick() from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
