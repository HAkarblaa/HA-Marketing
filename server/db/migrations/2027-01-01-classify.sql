-- التصنيفات (2027-01-01): الوزاري حسب المادة والسنة والدور، دراستي حسب صفي، وعدد اللاعبين أونلاين.
-- يعتمد على 2027-01-01-eclasses.sql (ha_edu_nodes / ha_edu_subjects).
begin;
set local lock_timeout = '15s';

alter table public.study_materials add column if not exists year int;
alter table public.study_materials add column if not exists exam_round text;
alter table public.study_materials add column if not exists edu_subject bigint;
create index if not exists study_materials_edu_subject on public.study_materials(edu_subject) where is_active;

-- أسماء المكتبة للمادة: المرحلة/الصف/الفرع
create or replace function public.ha_edu_lib(p_subject bigint, out stage text, out grade text, out branch text, out subject text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare cur bigint; k text; nm text; pid bigint;
begin
  select s.node_id, s.name into cur, subject from public.ha_edu_subjects s where s.id = p_subject;
  while cur is not null loop
    select n.kind, coalesce(n.lib_name, n.name), n.parent_id into k, nm, pid from public.ha_edu_nodes n where n.id = cur;
    if k = 'branch' then branch := nm; elsif k = 'grade' then grade := nm; else stage := nm; end if;
    cur := pid;
  end loop;
end $$;

-- ملفات مادة معينة بالمكتبة (المربوطة بالمادة + القديمة اللي نفس الأسماء)
create or replace function public.ha_edu_subject_materials(p_subject bigint) returns setof public.study_materials
language sql stable security definer set search_path = public, pg_temp as $$
  select m.* from public.study_materials m, public.ha_edu_lib(p_subject) l
  where m.is_active and (m.edu_subject = p_subject or (m.edu_subject is null
    and btrim(coalesce(m.stage, '')) = btrim(coalesce(l.stage, '')) and btrim(coalesce(m.grade, '')) = btrim(coalesce(l.grade, ''))
    and btrim(coalesce(m.branch_name, '')) = btrim(coalesce(l.branch, '')) and btrim(coalesce(m.subject, '')) = btrim(coalesce(l.subject, ''))))
$$;
revoke all on function public.ha_edu_subject_materials(bigint) from public, anon;
grant execute on function public.ha_edu_subject_materials(bigint) to authenticated;

-- ===== الأدمن: رفع وزاري =====
create or replace function public.ha_admin_ministerial_add(p_subject bigint, p_year int, p_round text, p_kind text, p_file_url text, p_title text default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare l record; mid text; t text;
begin
  if not public.ha_edu_is_admin() then raise exception 'Not allowed'; end if;
  if p_year is null or p_year < 1990 or p_year > 2100 then raise exception 'اكتب السنة صح'; end if;
  if p_round not in ('الدور الأول', 'الدور الثاني', 'الدور الثالث', 'التمهيدي') then raise exception 'اختار الدور'; end if;
  if p_kind not in ('questions', 'solutions') then raise exception 'اختار أسئلة أو حلول'; end if;
  if coalesce(btrim(p_file_url), '') = '' then raise exception 'ارفع الملف'; end if;
  select * into l from public.ha_edu_lib(p_subject);
  if l.subject is null then raise exception 'المادة مو موجودة'; end if;
  t := coalesce(nullif(btrim(p_title), ''), case p_kind when 'questions' then 'أسئلة ' else 'حلول ' end || l.subject || ' ' || p_year || ' — ' || p_round);
  insert into public.study_materials(stage, grade, branch_name, subject, title, material_type, file_url, is_active, year, exam_round, edu_subject)
    values (l.stage, l.grade, l.branch, l.subject, t, p_kind, p_file_url, true, p_year, p_round, p_subject)
    returning id::text into mid;
  return mid;
end $$;
grant execute on function public.ha_admin_ministerial_add(bigint, int, text, text, text, text) to authenticated;

create or replace function public.ha_admin_material_hide(p_id text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.ha_edu_is_admin() then raise exception 'Not allowed'; end if;
  update public.study_materials set is_active = false where id::text = p_id;
  return true;
end $$;
grant execute on function public.ha_admin_material_hide(text) to authenticated;

-- ===== الوزاري للطالب: سنوات ← أدوار ← ملفات =====
create or replace function public.ha_ministerial_subject(p_subject bigint) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('year', y.year, 'rounds', y.rounds) order by y.year desc), '[]'::jsonb) from (
    select m.year, jsonb_agg(jsonb_build_object('id', m.id::text, 'kind', m.material_type, 'round', m.exam_round, 'title', m.title) order by m.exam_round, m.material_type) as rounds
    from public.ha_edu_subject_materials(p_subject) m
    where m.material_type in ('questions', 'solutions') and m.year is not null
    group by m.year) y
$$;
grant execute on function public.ha_ministerial_subject(bigint) to authenticated;

-- ===== دراستي حسب صفي =====
create or replace function public.ha_study_grade_summary(p_leaf bigint) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'icon', s.icon,
      'book', s.book_material, 'book_name', s.book_name,
      'books', (select count(*) from public.ha_edu_subject_materials(s.id) m where m.material_type = 'book'),
      'notes', (select count(*) from public.ha_edu_subject_materials(s.id) m where m.material_type in ('notes', 'lesson', 'video')),
      'years', (select count(distinct m.year) from public.ha_edu_subject_materials(s.id) m where m.material_type in ('questions', 'solutions') and m.year is not null),
      'classes', (select count(*) from public.ha_eclasses e where e.subject_id = s.id and not e.archived)) order by s.sort, s.id), '[]'::jsonb)
  from public.ha_edu_subjects s where s.node_id = p_leaf and s.active
$$;
grant execute on function public.ha_study_grade_summary(bigint) to authenticated;

create or replace function public.ha_study_subject_files(p_subject bigint, p_kind text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id::text, 'title', m.title, 'type', m.material_type, 'desc', m.description, 'url', m.external_url, 'file', m.file_url is not null) order by m.created_at desc), '[]'::jsonb)
  from public.ha_edu_subject_materials(p_subject) m
  where case p_kind when 'books' then m.material_type = 'book' when 'notes' then m.material_type in ('notes', 'lesson', 'video') else m.material_type not in ('questions', 'solutions') end
$$;
grant execute on function public.ha_study_subject_files(bigint, text) to authenticated;

-- ===== كم واحد يلعب هسة (آخر دقيقتين) =====
create or replace function public.ha_games_online() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(game, n), '{}'::jsonb) from (
    select game, count(distinct user_id) as n from public.ha_game_presence where seen > now() - interval '2 minutes' group by game) x
$$;
grant execute on function public.ha_games_online() to anon, authenticated;

commit;
notify pgrst, 'reload schema';
