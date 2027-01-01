-- الصفوف الإلكترونية (2027-01-01)
-- الأدمن يبني الشجرة: مرحلة ← صف ← فرع (اختياري) ← مواد، ولكل مادة كتاب ينضاف لمكتبة الكتب (study_materials)
-- ولملفات كل صف إلكتروني مال المادة. المدرس المقبول (study_teachers) يسوي صف إلكتروني بكود E + 6
-- (رابط j.html?c= و QR)، فيه: تبليغات، طلاب، ملفات، امتحانات (اختيار من متعدد تنصحح وحدها) وكروب محادثة.
begin;
set local lock_timeout = '15s';

-- ===== الشجرة =====
create table if not exists public.ha_edu_nodes (
  id bigserial primary key,
  parent_id bigint references public.ha_edu_nodes(id) on delete cascade,
  kind text not null check (kind in ('stage', 'grade', 'branch')),
  name text not null check (char_length(name) between 1 and 60),
  lib_name text,                     -- الاسم بمكتبة الكتب (study_materials.stage/grade/branch_name)
  icon text not null default '🏫',
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists ha_edu_nodes_parent on public.ha_edu_nodes(parent_id, sort);

create table if not exists public.ha_edu_subjects (
  id bigserial primary key,
  node_id bigint not null references public.ha_edu_nodes(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  icon text not null default '📘',
  sort int not null default 0,
  active boolean not null default true,
  book_material text,               -- study_materials.id (نص حتى يمشي ويا أي نوع)
  book_name text,
  created_at timestamptz not null default now()
);
create index if not exists ha_edu_subjects_node on public.ha_edu_subjects(node_id, sort);

alter table public.ha_edu_nodes enable row level security;
alter table public.ha_edu_subjects enable row level security;
drop policy if exists ha_edu_nodes_read on public.ha_edu_nodes;
create policy ha_edu_nodes_read on public.ha_edu_nodes for select using (active);
drop policy if exists ha_edu_subjects_read on public.ha_edu_subjects;
create policy ha_edu_subjects_read on public.ha_edu_subjects for select using (active);
grant select on public.ha_edu_nodes, public.ha_edu_subjects to anon, authenticated;

-- ===== الصفوف =====
create table if not exists public.ha_eclasses (
  id bigserial primary key,
  subject_id bigint not null references public.ha_edu_subjects(id) on delete restrict,
  teacher_id uuid not null,
  title text not null check (char_length(title) between 2 and 80),
  code text not null unique check (code ~ '^E[A-Z2-9]{6}$'),
  join_mode text not null default 'approve' check (join_mode in ('approve', 'open')),
  chat_id uuid,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists ha_eclasses_teacher on public.ha_eclasses(teacher_id);
create index if not exists ha_eclasses_subject on public.ha_eclasses(subject_id) where not archived;

create table if not exists public.ha_eclass_members (
  class_id bigint not null references public.ha_eclasses(id) on delete cascade,
  user_id uuid not null,
  status text not null default 'pending' check (status in ('pending', 'active', 'removed')),
  created_at timestamptz not null default now(),
  joined_at timestamptz,
  primary key (class_id, user_id)
);
create index if not exists ha_eclass_members_user on public.ha_eclass_members(user_id, status);

create table if not exists public.ha_eclass_posts (
  id bigserial primary key,
  class_id bigint not null references public.ha_eclasses(id) on delete cascade,
  author_id uuid not null,
  body text not null check (char_length(body) between 1 and 3000),
  created_at timestamptz not null default now()
);
create index if not exists ha_eclass_posts_class on public.ha_eclass_posts(class_id, created_at desc);
create table if not exists public.ha_eclass_reads (
  post_id bigint not null references public.ha_eclass_posts(id) on delete cascade,
  user_id uuid not null,
  at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.ha_eclass_files (
  id bigserial primary key,
  class_id bigint not null references public.ha_eclasses(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  path text not null,
  size bigint,
  mime text,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists ha_eclass_files_class on public.ha_eclass_files(class_id, created_at desc);

create table if not exists public.ha_eclass_exams (
  id bigserial primary key,
  class_id bigint not null references public.ha_eclasses(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  questions jsonb not null default '[]'::jsonb,   -- [{q, options:[...], answer:int}]
  minutes int not null default 20 check (minutes between 1 and 300),
  published boolean not null default false,
  closed boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists ha_eclass_exams_class on public.ha_eclass_exams(class_id, created_at desc);
create table if not exists public.ha_eclass_attempts (
  exam_id bigint not null references public.ha_eclass_exams(id) on delete cascade,
  user_id uuid not null,
  answers jsonb not null default '[]'::jsonb,
  score int not null default 0,
  total int not null default 0,
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  primary key (exam_id, user_id)
);

alter table public.ha_eclasses enable row level security;
alter table public.ha_eclass_members enable row level security;
alter table public.ha_eclass_posts enable row level security;
alter table public.ha_eclass_reads enable row level security;
alter table public.ha_eclass_files enable row level security;
alter table public.ha_eclass_exams enable row level security;
alter table public.ha_eclass_attempts enable row level security;
-- كل القراءة والكتابة تصير عبر الدوال تحت

-- ===== مساعدات =====
create or replace function public.ha_edu_is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.is_super_admin(), false) or coalesce(public.ha_is_admin(), false)
$$;
grant execute on function public.ha_edu_is_admin() to authenticated;

create or replace function public.ha_edu_is_teacher(p_uid uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare ok boolean := false;
begin
  if p_uid is null then return false; end if;
  begin
    execute 'select exists (select 1 from public.study_teachers where user_id = $1 and coalesce(is_approved, false) and coalesce(is_active, true))' into ok using p_uid;
  exception when others then ok := false; end;
  return ok or coalesce(public.is_super_admin(), false);
end $$;
grant execute on function public.ha_edu_is_teacher(uuid) to authenticated;

create or replace function public.ha_eclass_role(p_class bigint, p_uid uuid default auth.uid()) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when exists (select 1 from public.ha_eclasses where id = p_class and teacher_id = p_uid) then 'teacher'
    when exists (select 1 from public.ha_eclass_members where class_id = p_class and user_id = p_uid and status = 'active') then 'student'
    when exists (select 1 from public.ha_eclass_members where class_id = p_class and user_id = p_uid and status = 'pending') then 'pending'
    else null end
$$;
grant execute on function public.ha_eclass_role(bigint, uuid) to authenticated;

-- مسار المادة كنص: "الإعدادية ← السادس ← العلمي"
create or replace function public.ha_edu_path(p_node bigint) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  with recursive up as (
    select id, parent_id, name, 0 as d from public.ha_edu_nodes where id = p_node
    union all select n.id, n.parent_id, n.name, up.d + 1 from public.ha_edu_nodes n join up on n.id = up.parent_id
  ) select string_agg(name, ' ← ' order by d desc) from up
$$;

create or replace function public.ha_eclass_newcode() returns text
language plpgsql volatile set search_path = public, pg_temp as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text; i int;
begin
  loop
    c := 'E';
    for i in 1..6 loop c := c || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    exit when not exists (select 1 from public.ha_eclasses where code = c);
  end loop;
  return c;
end $$;

create or replace function public.ha_eclass_sys(p_class bigint, p_body text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c uuid; mid bigint;
begin
  select chat_id into c from public.ha_eclasses where id = p_class;
  if c is null then return; end if;
  begin
    insert into public.ha_chat_messages(conversation_id, sender_id, kind, body) values (c, auth.uid(), 'system', left(p_body, 500)) returning id into mid;
    update public.ha_chat_conversations set last_message_at = now(), last_message_id = mid where id = c;
  exception when others then null; end;
end $$;
revoke all on function public.ha_eclass_sys(bigint, text) from public, anon, authenticated;

-- ===== الشجرة للكل =====
create or replace function public.ha_edu_tree() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'nodes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'parent', parent_id, 'kind', kind, 'name', name, 'lib', lib_name, 'icon', icon, 'sort', sort) order by sort, id) from public.ha_edu_nodes where active), '[]'::jsonb),
    'subjects', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'node', s.node_id, 'name', s.name, 'icon', s.icon, 'sort', s.sort, 'book', s.book_material, 'book_name', s.book_name,
        'classes', (select count(*) from public.ha_eclasses e where e.subject_id = s.id and not e.archived)) order by s.sort, s.id)
      from public.ha_edu_subjects s where s.active), '[]'::jsonb),
    'admin', coalesce(public.ha_edu_is_admin(), false),
    'teacher', public.ha_edu_is_teacher(auth.uid()))
$$;
grant execute on function public.ha_edu_tree() to anon, authenticated;

-- ===== الأدمن =====
create or replace function public.ha_admin_edu_node_save(p_id bigint, p_parent bigint, p_kind text, p_name text, p_icon text default null, p_sort int default null, p_lib text default null) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare rid bigint; nm text := btrim(coalesce(p_name, ''));
begin
  if not public.ha_edu_is_admin() then raise exception 'Not allowed'; end if;
  if nm = '' then raise exception 'اكتب الاسم'; end if;
  if p_id is null then
    if p_kind not in ('stage', 'grade', 'branch') then raise exception 'نوع غلط'; end if;
    if p_kind <> 'stage' and p_parent is null then raise exception 'لازم تختار وين ينضاف'; end if;
    insert into public.ha_edu_nodes(parent_id, kind, name, icon, sort, lib_name)
      values (case when p_kind = 'stage' then null else p_parent end, p_kind, left(nm, 60), coalesce(nullif(btrim(p_icon), ''), case p_kind when 'stage' then '🏫' when 'grade' then '📗' else '🔹' end),
              coalesce(p_sort, (select coalesce(max(sort), 0) + 1 from public.ha_edu_nodes where parent_id is not distinct from p_parent)), nullif(btrim(coalesce(p_lib, '')), ''))
      returning id into rid;
  else
    update public.ha_edu_nodes set name = left(nm, 60), icon = coalesce(nullif(btrim(p_icon), ''), icon), sort = coalesce(p_sort, sort),
      lib_name = case when p_lib is null then lib_name else nullif(btrim(p_lib), '') end where id = p_id returning id into rid;
  end if;
  return rid;
end $$;
grant execute on function public.ha_admin_edu_node_save(bigint, bigint, text, text, text, int, text) to authenticated;

create or replace function public.ha_admin_edu_node_delete(p_id bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.ha_edu_is_admin() then raise exception 'Not allowed'; end if;
  if exists (with recursive d as (select id from public.ha_edu_nodes where id = p_id union all select n.id from public.ha_edu_nodes n join d on n.parent_id = d.id)
             select 1 from public.ha_eclasses e join public.ha_edu_subjects s on s.id = e.subject_id where s.node_id in (select id from d) and not e.archived) then
    -- بيه صفوف شغالة: نخفيه بس
    with recursive d as (select id from public.ha_edu_nodes where id = p_id union all select n.id from public.ha_edu_nodes n join d on n.parent_id = d.id)
    update public.ha_edu_nodes set active = false where id in (select id from d);
  else
    delete from public.ha_edu_nodes where id = p_id;
  end if;
  return true;
end $$;
grant execute on function public.ha_admin_edu_node_delete(bigint) to authenticated;

create or replace function public.ha_admin_edu_subject_save(p_id bigint, p_node bigint, p_name text, p_icon text default null, p_sort int default null) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare rid bigint; nm text := btrim(coalesce(p_name, ''));
begin
  if not public.ha_edu_is_admin() then raise exception 'Not allowed'; end if;
  if nm = '' then raise exception 'اكتب اسم المادة'; end if;
  if p_id is null then
    if not exists (select 1 from public.ha_edu_nodes where id = p_node) then raise exception 'اختار الصف'; end if;
    insert into public.ha_edu_subjects(node_id, name, icon, sort) values (p_node, left(nm, 60), coalesce(nullif(btrim(p_icon), ''), '📘'),
      coalesce(p_sort, (select coalesce(max(sort), 0) + 1 from public.ha_edu_subjects where node_id = p_node))) returning id into rid;
  else
    update public.ha_edu_subjects set name = left(nm, 60), icon = coalesce(nullif(btrim(p_icon), ''), icon), sort = coalesce(p_sort, sort) where id = p_id returning id into rid;
  end if;
  return rid;
end $$;
grant execute on function public.ha_admin_edu_subject_save(bigint, bigint, text, text, int) to authenticated;

create or replace function public.ha_admin_edu_subject_delete(p_id bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.ha_edu_is_admin() then raise exception 'Not allowed'; end if;
  if exists (select 1 from public.ha_eclasses where subject_id = p_id) then
    update public.ha_edu_subjects set active = false where id = p_id;
  else
    delete from public.ha_edu_subjects where id = p_id;
  end if;
  return true;
end $$;
grant execute on function public.ha_admin_edu_subject_delete(bigint) to authenticated;

-- كتاب المادة: ينضاف لمكتبة الكتب (study_materials) ويطلع بملفات كل صف مال المادة
create or replace function public.ha_admin_edu_subject_book(p_subject bigint, p_file_url text, p_title text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.ha_edu_subjects; st text; gr text; br text; k text; nm text; pid bigint; mid text; cur bigint;
begin
  if not public.ha_edu_is_admin() then raise exception 'Not allowed'; end if;
  select * into s from public.ha_edu_subjects where id = p_subject;
  if not found then raise exception 'المادة مو موجودة'; end if;
  -- نطلع من الفرع/الصف للمرحلة ونطلع أسماء المكتبة
  cur := s.node_id;
  while cur is not null loop
    select kind, coalesce(lib_name, name), parent_id into k, nm, pid from public.ha_edu_nodes where id = cur;
    if k = 'branch' then br := nm; elsif k = 'grade' then gr := nm; else st := nm; end if;
    cur := pid;
  end loop;
  if s.book_material is not null then
    update public.study_materials set is_active = false where id::text = s.book_material;
  end if;
  insert into public.study_materials(stage, grade, branch_name, subject, title, material_type, file_url, is_active)
    values (st, gr, br, s.name, coalesce(nullif(btrim(p_title), ''), 'كتاب ' || s.name), 'book', p_file_url, true)
    returning id::text into mid;
  update public.ha_edu_subjects set book_material = mid, book_name = coalesce(nullif(btrim(p_title), ''), 'كتاب ' || s.name) where id = p_subject;
  return mid;
end $$;
grant execute on function public.ha_admin_edu_subject_book(bigint, text, text) to authenticated;

-- ===== المدرس =====
create or replace function public.ha_eclass_create(p_subject bigint, p_title text, p_mode text default 'approve') returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); s public.ha_edu_subjects; c uuid; rid bigint; cd text; t text := btrim(coalesce(p_title, ''));
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  if not public.ha_edu_is_teacher(me) then raise exception 'الصفوف يسويها المدرسين المقبولين بس'; end if;
  select * into s from public.ha_edu_subjects where id = p_subject and active;
  if not found then raise exception 'اختار المادة'; end if;
  if char_length(t) < 2 then raise exception 'اكتب اسم الصف'; end if;
  if (select count(*) from public.ha_eclasses where teacher_id = me and not archived) >= 30 then raise exception 'وصلت الحد (30 صف)'; end if;
  begin
    insert into public.ha_chat_conversations(kind, title, about, created_by) values ('group', left('🏫 ' || s.name || ' — ' || t, 80), 'كروب الصف الإلكتروني', me) returning id into c;
    insert into public.ha_chat_members(conversation_id, user_id, role) values (c, me, 'owner');
  exception when others then c := null; end;
  cd := public.ha_eclass_newcode();
  insert into public.ha_eclasses(subject_id, teacher_id, title, code, join_mode, chat_id)
    values (p_subject, me, left(t, 80), cd, case when p_mode = 'open' then 'open' else 'approve' end, c) returning id into rid;
  return jsonb_build_object('id', rid, 'code', cd);
end $$;
grant execute on function public.ha_eclass_create(bigint, text, text) to authenticated;

create or replace function public.ha_eclass_update(p_id bigint, p_title text, p_mode text, p_archived boolean default false) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if public.ha_eclass_role(p_id) is distinct from 'teacher' then raise exception 'Not allowed'; end if;
  update public.ha_eclasses set title = coalesce(nullif(left(btrim(coalesce(p_title, '')), 80), ''), title),
    join_mode = case when p_mode in ('approve', 'open') then p_mode else join_mode end, archived = coalesce(p_archived, archived) where id = p_id;
  return true;
end $$;
grant execute on function public.ha_eclass_update(bigint, text, text, boolean) to authenticated;

create or replace function public.ha_eclass_new_code(p_id bigint) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare cd text;
begin
  if public.ha_eclass_role(p_id) is distinct from 'teacher' then raise exception 'Not allowed'; end if;
  cd := public.ha_eclass_newcode();
  update public.ha_eclasses set code = cd where id = p_id;
  return cd;
end $$;
grant execute on function public.ha_eclass_new_code(bigint) to authenticated;

-- ===== صفوفي + تصفح =====
create or replace function public.ha_eclass_card(e public.ha_eclasses) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', e.id, 'title', e.title, 'subject', s.name, 'icon', s.icon, 'path', public.ha_edu_path(s.node_id),
    'teacher', coalesce((select coalesce(display_name, '') from public.study_teachers t where t.user_id = e.teacher_id and coalesce(display_name, '') <> ''), p.full_name, p.username, 'مدرّس'),
    'students', (select count(*) from public.ha_eclass_members m where m.class_id = e.id and m.status = 'active'),
    'mode', e.join_mode)
  from public.ha_edu_subjects s left join public.profiles p on p.id = e.teacher_id where s.id = e.subject_id
$$;
revoke all on function public.ha_eclass_card(public.ha_eclasses) from public, anon;
grant execute on function public.ha_eclass_card(public.ha_eclasses) to authenticated;

create or replace function public.ha_eclass_mine() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'teaching', coalesce((select jsonb_agg(public.ha_eclass_card(e) || jsonb_build_object('code', e.code,
        'pending', (select count(*) from public.ha_eclass_members m where m.class_id = e.id and m.status = 'pending')) order by e.created_at desc)
      from public.ha_eclasses e where e.teacher_id = auth.uid() and not e.archived), '[]'::jsonb),
    'learning', coalesce((select jsonb_agg(public.ha_eclass_card(e) || jsonb_build_object('status', m.status,
        'unread', (select count(*) from public.ha_eclass_posts p where p.class_id = e.id and not exists (select 1 from public.ha_eclass_reads r where r.post_id = p.id and r.user_id = auth.uid())),
        'exams', (select count(*) from public.ha_eclass_exams x where x.class_id = e.id and x.published and not x.closed and not exists (select 1 from public.ha_eclass_attempts a where a.exam_id = x.id and a.user_id = auth.uid() and a.submitted_at is not null)))
        order by m.created_at desc)
      from public.ha_eclass_members m join public.ha_eclasses e on e.id = m.class_id where m.user_id = auth.uid() and m.status in ('active', 'pending') and not e.archived), '[]'::jsonb),
    'teacher', public.ha_edu_is_teacher(auth.uid()))
$$;
grant execute on function public.ha_eclass_mine() to authenticated;

create or replace function public.ha_eclass_browse(p_subject bigint) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(public.ha_eclass_card(e) || jsonb_build_object('my', public.ha_eclass_role(e.id)) order by e.created_at desc), '[]'::jsonb)
  from public.ha_eclasses e where e.subject_id = p_subject and not e.archived
$$;
grant execute on function public.ha_eclass_browse(bigint) to authenticated;

-- صفحة الرابط (حتى للي ما مسجل)
create or replace function public.ha_eclass_public(p_code text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('title', e.title, 'subject', s.name, 'icon', s.icon, 'path', public.ha_edu_path(s.node_id),
    'teacher', coalesce((select display_name from public.study_teachers t where t.user_id = e.teacher_id and coalesce(display_name, '') <> ''), p.full_name, 'مدرّس'),
    'students', (select count(*) from public.ha_eclass_members m where m.class_id = e.id and m.status = 'active'))
  from public.ha_eclasses e join public.ha_edu_subjects s on s.id = e.subject_id left join public.profiles p on p.id = e.teacher_id
  where e.code = upper(btrim(coalesce(p_code, ''))) and not e.archived
$$;
grant execute on function public.ha_eclass_public(text) to anon, authenticated;

-- ===== الانضمام =====
create or replace function public.ha_eclass_add_member(p_class bigint, p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare e public.ha_eclasses;
begin
  select * into e from public.ha_eclasses where id = p_class;
  insert into public.ha_eclass_members(class_id, user_id, status, joined_at) values (p_class, p_user, 'active', now())
    on conflict (class_id, user_id) do update set status = 'active', joined_at = coalesce(public.ha_eclass_members.joined_at, now());
  if e.chat_id is not null then
    begin insert into public.ha_chat_members(conversation_id, user_id, role) values (e.chat_id, p_user, 'member') on conflict do nothing; exception when others then null; end;
  end if;
end $$;
revoke all on function public.ha_eclass_add_member(bigint, uuid) from public, anon, authenticated;

-- بالكود/الرابط/QR: يدخل مباشرة
create or replace function public.ha_eclass_join(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); e public.ha_eclasses; nm text;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'login'); end if;
  select * into e from public.ha_eclasses where code = upper(btrim(coalesce(p_code, ''))) and not archived;
  if not found then return jsonb_build_object('ok', false, 'why', 'code'); end if;
  if e.teacher_id = me then return jsonb_build_object('ok', true, 'id', e.id, 'already', true); end if;
  if exists (select 1 from public.ha_eclass_members where class_id = e.id and user_id = me and status = 'active') then return jsonb_build_object('ok', true, 'id', e.id, 'already', true); end if;
  if exists (select 1 from public.ha_eclass_members where class_id = e.id and user_id = me and status = 'removed') then return jsonb_build_object('ok', false, 'why', 'removed'); end if;
  if (select count(*) from public.ha_eclass_members where class_id = e.id and status = 'active') >= 500 then return jsonb_build_object('ok', false, 'why', 'full'); end if;
  perform public.ha_eclass_add_member(e.id, me);
  nm := coalesce((select coalesce(full_name, username) from public.profiles where id = me), 'طالب');
  perform public.ha_try_notify(e.teacher_id, '🏫 طالب جديد', nm || ' انضم لصف ' || e.title, 'general');
  return jsonb_build_object('ok', true, 'id', e.id, 'title', e.title);
end $$;
grant execute on function public.ha_eclass_join(text) to authenticated;

-- طلب انضمام بدون كود (صف «بموافقتي» ينتظر، صف «مفتوح» يدخل مباشرة)
create or replace function public.ha_eclass_request(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); e public.ha_eclasses; nm text; r text;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  select * into e from public.ha_eclasses where id = p_id and not archived;
  if not found then raise exception 'الصف مو موجود'; end if;
  r := public.ha_eclass_role(p_id, me);
  if r in ('teacher', 'student', 'pending') then return jsonb_build_object('ok', true, 'status', r); end if;
  if exists (select 1 from public.ha_eclass_members where class_id = p_id and user_id = me and status = 'removed') then raise exception 'ما تگدر تنضم لهذا الصف'; end if;
  nm := coalesce((select coalesce(full_name, username) from public.profiles where id = me), 'طالب');
  if e.join_mode = 'open' then
    perform public.ha_eclass_add_member(p_id, me);
    perform public.ha_try_notify(e.teacher_id, '🏫 طالب جديد', nm || ' انضم لصف ' || e.title, 'general');
    return jsonb_build_object('ok', true, 'status', 'student');
  end if;
  insert into public.ha_eclass_members(class_id, user_id, status) values (p_id, me, 'pending') on conflict (class_id, user_id) do update set status = 'pending', created_at = now();
  perform public.ha_try_notify(e.teacher_id, '🙋 طلب انضمام', nm || ' يريد ينضم لصف ' || e.title, 'general');
  return jsonb_build_object('ok', true, 'status', 'pending');
end $$;
grant execute on function public.ha_eclass_request(bigint) to authenticated;

create or replace function public.ha_eclass_leave(p_id bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare e public.ha_eclasses;
begin
  select * into e from public.ha_eclasses where id = p_id;
  delete from public.ha_eclass_members where class_id = p_id and user_id = auth.uid() and status in ('active', 'pending');
  if e.chat_id is not null then delete from public.ha_chat_members where conversation_id = e.chat_id and user_id = auth.uid() and role <> 'owner'; end if;
  return true;
end $$;
grant execute on function public.ha_eclass_leave(bigint) to authenticated;

-- ===== صفحة الصف =====
create or replace function public.ha_eclass_get(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); e public.ha_eclasses; r text; s public.ha_edu_subjects;
begin
  select * into e from public.ha_eclasses where id = p_id;
  if not found then raise exception 'الصف مو موجود'; end if;
  r := public.ha_eclass_role(p_id, me);
  if r is null and not coalesce(public.is_super_admin(), false) then
    return jsonb_build_object('role', null, 'card', public.ha_eclass_card(e));
  end if;
  select * into s from public.ha_edu_subjects where id = e.subject_id;
  return jsonb_build_object('role', coalesce(r, 'admin'), 'card', public.ha_eclass_card(e),
    'code', case when r = 'teacher' or coalesce(public.is_super_admin(), false) then e.code end,
    'mode', e.join_mode, 'chat_id', case when r in ('teacher', 'student') then e.chat_id end, 'archived', e.archived,
    'book', case when s.book_material is not null then jsonb_build_object('id', s.book_material, 'name', s.book_name) end,
    'pending', case when r = 'teacher' then (select count(*) from public.ha_eclass_members where class_id = p_id and status = 'pending') end,
    'files', case when r in ('teacher', 'student', 'admin') or coalesce(public.is_super_admin(), false) then coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'path', f.path, 'size', f.size, 'mime', f.mime, 'at', f.created_at) order by f.created_at desc) from public.ha_eclass_files f where f.class_id = p_id), '[]'::jsonb) end);
end $$;
grant execute on function public.ha_eclass_get(bigint) to authenticated;

create or replace function public.ha_eclass_members_list(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r text := public.ha_eclass_role(p_id);
begin
  if r is distinct from 'teacher' and not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'status', m.status, 'at', coalesce(m.joined_at, m.created_at),
      'name', coalesce(p.full_name, p.username, 'طالب'), 'avatar', p.avatar_url,
      'last', (select a.score || '/' || a.total from public.ha_eclass_attempts a join public.ha_eclass_exams x on x.id = a.exam_id where x.class_id = p_id and a.user_id = m.user_id and a.submitted_at is not null order by a.submitted_at desc limit 1))
      order by (m.status = 'pending') desc, p.full_name)
    from public.ha_eclass_members m left join public.profiles p on p.id = m.user_id where m.class_id = p_id and m.status in ('pending', 'active')), '[]'::jsonb);
end $$;
grant execute on function public.ha_eclass_members_list(bigint) to authenticated;

create or replace function public.ha_eclass_member_set(p_id bigint, p_user uuid, p_action text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare e public.ha_eclasses;
begin
  if public.ha_eclass_role(p_id) is distinct from 'teacher' then raise exception 'Not allowed'; end if;
  select * into e from public.ha_eclasses where id = p_id;
  if p_action = 'accept' then
    perform public.ha_eclass_add_member(p_id, p_user);
    perform public.ha_try_notify(p_user, '✅ انقبلت بالصف', 'صرت طالب بصف ' || e.title, 'general');
  elsif p_action = 'reject' then
    delete from public.ha_eclass_members where class_id = p_id and user_id = p_user and status = 'pending';
  elsif p_action = 'remove' then
    update public.ha_eclass_members set status = 'removed' where class_id = p_id and user_id = p_user;
    if e.chat_id is not null then delete from public.ha_chat_members where conversation_id = e.chat_id and user_id = p_user and role <> 'owner'; end if;
  else raise exception 'عملية غلط'; end if;
  return true;
end $$;
grant execute on function public.ha_eclass_member_set(bigint, uuid, text) to authenticated;

-- ===== التبليغات =====
create or replace function public.ha_eclass_post(p_id bigint, p_body text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare e public.ha_eclasses; rid bigint; b text := btrim(coalesce(p_body, ''));
begin
  if public.ha_eclass_role(p_id) is distinct from 'teacher' then raise exception 'Not allowed'; end if;
  if b = '' then raise exception 'اكتب التبليغ'; end if;
  select * into e from public.ha_eclasses where id = p_id;
  insert into public.ha_eclass_posts(class_id, author_id, body) values (p_id, auth.uid(), left(b, 3000)) returning id into rid;
  insert into public.notifications(user_id, title, message, link, kind)
    select m.user_id, '📢 ' || e.title, left(b, 140), 'eclass.html?id=' || p_id, 'general'
      from public.ha_eclass_members m where m.class_id = p_id and m.status = 'active';
  perform public.ha_eclass_sys(p_id, '📢 تبليغ: ' || left(b, 300));
  return rid;
end $$;
grant execute on function public.ha_eclass_post(bigint, text) to authenticated;

create or replace function public.ha_eclass_post_delete(p_post bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare c bigint;
begin
  select class_id into c from public.ha_eclass_posts where id = p_post;
  if public.ha_eclass_role(c) is distinct from 'teacher' then raise exception 'Not allowed'; end if;
  delete from public.ha_eclass_posts where id = p_post;
  return true;
end $$;
grant execute on function public.ha_eclass_post_delete(bigint) to authenticated;

-- تنقرا + تتعلم «شافها»
create or replace function public.ha_eclass_posts(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r text := public.ha_eclass_role(p_id); out jsonb;
begin
  if r not in ('teacher', 'student') and not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'body', p.body, 'at', p.created_at,
      'seen', case when r = 'teacher' then (select count(*) from public.ha_eclass_reads x where x.post_id = p.id) end) order by p.created_at desc), '[]'::jsonb)
    into out from (select * from public.ha_eclass_posts where class_id = p_id order by created_at desc limit 100) p;
  if r = 'student' then
    insert into public.ha_eclass_reads(post_id, user_id) select id, auth.uid() from public.ha_eclass_posts where class_id = p_id on conflict do nothing;
  end if;
  return jsonb_build_object('posts', out, 'students', (select count(*) from public.ha_eclass_members where class_id = p_id and status = 'active'));
end $$;
grant execute on function public.ha_eclass_posts(bigint) to authenticated;

-- ===== الملفات =====
insert into storage.buckets (id, name, public) values ('eclass', 'eclass', false) on conflict (id) do update set public = false;

create or replace function public.ha_eclass_file_ok(p_name text, p_write boolean) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare cid bigint;
begin
  begin cid := split_part(p_name, '/', 1)::bigint; exception when others then return false; end;
  if p_write then return public.ha_eclass_role(cid) = 'teacher'; end if;
  return public.ha_eclass_role(cid) in ('teacher', 'student') or coalesce(public.is_super_admin(), false);
end $$;
grant execute on function public.ha_eclass_file_ok(text, boolean) to authenticated;

drop policy if exists eclass_files_insert on storage.objects;
create policy eclass_files_insert on storage.objects for insert to authenticated with check (bucket_id = 'eclass' and public.ha_eclass_file_ok(name, true));
drop policy if exists eclass_files_read on storage.objects;
create policy eclass_files_read on storage.objects for select to authenticated using (bucket_id = 'eclass' and public.ha_eclass_file_ok(name, false));
drop policy if exists eclass_files_delete on storage.objects;
create policy eclass_files_delete on storage.objects for delete to authenticated using (bucket_id = 'eclass' and public.ha_eclass_file_ok(name, true));

create or replace function public.ha_eclass_file_add(p_id bigint, p_name text, p_path text, p_size bigint, p_mime text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare rid bigint; e public.ha_eclasses;
begin
  if public.ha_eclass_role(p_id) is distinct from 'teacher' then raise exception 'Not allowed'; end if;
  if split_part(coalesce(p_path, ''), '/', 1) <> p_id::text then raise exception 'مسار غلط'; end if;
  select * into e from public.ha_eclasses where id = p_id;
  insert into public.ha_eclass_files(class_id, name, path, size, mime, created_by) values (p_id, left(btrim(p_name), 160), p_path, p_size, left(coalesce(p_mime, ''), 100), auth.uid()) returning id into rid;
  insert into public.notifications(user_id, title, message, link, kind)
    select m.user_id, '📁 ' || e.title, 'ملف جديد: ' || left(btrim(p_name), 100), 'eclass.html?id=' || p_id || '&t=files', 'general'
      from public.ha_eclass_members m where m.class_id = p_id and m.status = 'active';
  return rid;
end $$;
grant execute on function public.ha_eclass_file_add(bigint, text, text, bigint, text) to authenticated;

create or replace function public.ha_eclass_file_delete(p_file bigint) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare f public.ha_eclass_files;
begin
  select * into f from public.ha_eclass_files where id = p_file;
  if not found or public.ha_eclass_role(f.class_id) is distinct from 'teacher' then raise exception 'Not allowed'; end if;
  delete from public.ha_eclass_files where id = p_file;
  return f.path;
end $$;
grant execute on function public.ha_eclass_file_delete(bigint) to authenticated;

-- كتاب المادة ينفتح لطلاب الصفوف مالتها هم (فوق شرط المرحلة الموجود)
create or replace function public.ha_study_file_allowed(p_name text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null and (
    coalesce(public.ha_is_admin(), false)
    or coalesce(public.is_super_admin(), false)
    or exists (
      select 1 from public.study_materials m
      join public.study_access_profiles a on a.user_id = auth.uid() and btrim(a.stage_name) = btrim(m.stage)
      where m.file_url like '%/study-materials/' || p_name
    )
    or exists (
      select 1 from public.study_materials m
      join public.ha_edu_subjects s on s.book_material = m.id::text
      join public.ha_eclasses e on e.subject_id = s.id
      where m.file_url like '%/study-materials/' || p_name
        and (e.teacher_id = auth.uid() or exists (select 1 from public.ha_eclass_members x where x.class_id = e.id and x.user_id = auth.uid() and x.status = 'active'))
    )
    or not exists (select 1 from public.study_materials m where m.file_url like '%/study-materials/' || p_name)
  );
$$;
grant execute on function public.ha_study_file_allowed(text) to authenticated;

-- ===== الامتحانات =====
create or replace function public.ha_eclass_exam_save(p_class bigint, p_id bigint, p_title text, p_questions jsonb, p_minutes int, p_publish boolean) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare rid bigint; q jsonb; n int; e public.ha_eclasses; was boolean := false;
begin
  if public.ha_eclass_role(p_class) is distinct from 'teacher' then raise exception 'Not allowed'; end if;
  if jsonb_typeof(p_questions) <> 'array' or jsonb_array_length(p_questions) = 0 then raise exception 'ضيف سؤال واحد على الأقل'; end if;
  if jsonb_array_length(p_questions) > 100 then raise exception 'أكثر شي 100 سؤال'; end if;
  for q in select * from jsonb_array_elements(p_questions) loop
    n := jsonb_array_length(coalesce(q->'options', '[]'::jsonb));
    if coalesce(btrim(q->>'q'), '') = '' or n < 2 or n > 6 then raise exception 'كل سؤال يحتاج نص و 2-6 اختيارات'; end if;
    if (q->>'answer') is null or (q->>'answer')::int < 0 or (q->>'answer')::int >= n then raise exception 'حدد الجواب الصح لكل سؤال'; end if;
  end loop;
  select * into e from public.ha_eclasses where id = p_class;
  if p_id is null then
    insert into public.ha_eclass_exams(class_id, title, questions, minutes, published) values (p_class, left(btrim(coalesce(p_title, 'امتحان')), 120), p_questions, coalesce(p_minutes, 20), coalesce(p_publish, false)) returning id into rid;
  else
    select published into was from public.ha_eclass_exams where id = p_id and class_id = p_class;
    if exists (select 1 from public.ha_eclass_attempts where exam_id = p_id) then raise exception 'أكو طلاب امتحنوا، ما يصير تعدله'; end if;
    update public.ha_eclass_exams set title = left(btrim(coalesce(p_title, title)), 120), questions = p_questions, minutes = coalesce(p_minutes, minutes), published = coalesce(p_publish, published) where id = p_id and class_id = p_class returning id into rid;
  end if;
  if coalesce(p_publish, false) and not coalesce(was, false) then
    insert into public.notifications(user_id, title, message, link, kind)
      select m.user_id, '📝 امتحان جديد', e.title || ': ' || left(btrim(coalesce(p_title, 'امتحان')), 80), 'eclass.html?id=' || p_class || '&t=exams', 'general'
        from public.ha_eclass_members m where m.class_id = p_class and m.status = 'active';
    perform public.ha_eclass_sys(p_class, '📝 امتحان جديد: ' || left(btrim(coalesce(p_title, 'امتحان')), 100));
  end if;
  return rid;
end $$;
grant execute on function public.ha_eclass_exam_save(bigint, bigint, text, jsonb, int, boolean) to authenticated;

create or replace function public.ha_eclass_exam_close(p_exam bigint, p_closed boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare c bigint;
begin
  select class_id into c from public.ha_eclass_exams where id = p_exam;
  if public.ha_eclass_role(c) is distinct from 'teacher' then raise exception 'Not allowed'; end if;
  if p_closed is null then
    if exists (select 1 from public.ha_eclass_attempts where exam_id = p_exam) then raise exception 'أكو طلاب امتحنوا، سدّه بدل الحذف'; end if;
    delete from public.ha_eclass_exams where id = p_exam;
  else
    update public.ha_eclass_exams set closed = p_closed where id = p_exam;
  end if;
  return true;
end $$;
grant execute on function public.ha_eclass_exam_close(bigint, boolean) to authenticated;

create or replace function public.ha_eclass_exams(p_class bigint) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r text := public.ha_eclass_role(p_class);
begin
  if r not in ('teacher', 'student') then raise exception 'Not allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'minutes', x.minutes, 'published', x.published, 'closed', x.closed, 'at', x.created_at,
      'count', jsonb_array_length(x.questions),
      'done', case when r = 'teacher' then (select count(*) from public.ha_eclass_attempts a where a.exam_id = x.id and a.submitted_at is not null) end,
      'avg', case when r = 'teacher' then (select round(avg(a.score::numeric * 100 / nullif(a.total, 0))) from public.ha_eclass_attempts a where a.exam_id = x.id and a.submitted_at is not null) end,
      'mine', case when r = 'student' then (select jsonb_build_object('score', a.score, 'total', a.total, 'done', a.submitted_at is not null) from public.ha_eclass_attempts a where a.exam_id = x.id and a.user_id = auth.uid()) end)
      order by x.created_at desc)
    from public.ha_eclass_exams x where x.class_id = p_class and (r = 'teacher' or x.published)), '[]'::jsonb);
end $$;
grant execute on function public.ha_eclass_exams(bigint) to authenticated;

-- الطالب: يبدي الامتحان (الأسئلة بدون الأجوبة). المدرس: الامتحان كامل + النتائج
create or replace function public.ha_eclass_exam_get(p_exam bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare x public.ha_eclass_exams; r text; a public.ha_eclass_attempts; left_s int;
begin
  select * into x from public.ha_eclass_exams where id = p_exam;
  if not found then raise exception 'الامتحان مو موجود'; end if;
  r := public.ha_eclass_role(x.class_id);
  if r = 'teacher' then
    return jsonb_build_object('role', 'teacher', 'exam', to_jsonb(x),
      'results', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(p.full_name, p.username, 'طالب'), 'score', t.score, 'total', t.total, 'at', t.submitted_at) order by t.score desc)
        from public.ha_eclass_attempts t left join public.profiles p on p.id = t.user_id where t.exam_id = p_exam and t.submitted_at is not null), '[]'::jsonb));
  end if;
  if r is distinct from 'student' or not x.published then raise exception 'Not allowed'; end if;
  select * into a from public.ha_eclass_attempts where exam_id = p_exam and user_id = auth.uid();
  if found and a.submitted_at is not null then
    -- خلص: يشوف أجوبته والجواب الصح
    return jsonb_build_object('role', 'student', 'done', true, 'title', x.title, 'score', a.score, 'total', a.total,
      'review', (select jsonb_agg(jsonb_build_object('q', q->>'q', 'options', q->'options', 'answer', (q->>'answer')::int, 'mine', a.answers->((i - 1)::int)) order by i)
                 from jsonb_array_elements(x.questions) with ordinality as t(q, i)));
  end if;
  if x.closed then raise exception 'الامتحان انسد'; end if;
  if not found then
    insert into public.ha_eclass_attempts(exam_id, user_id, total) values (p_exam, auth.uid(), jsonb_array_length(x.questions)) returning * into a;
  end if;
  left_s := greatest(0, x.minutes * 60 - extract(epoch from now() - a.started_at)::int);
  return jsonb_build_object('role', 'student', 'done', false, 'title', x.title, 'minutes', x.minutes, 'left', left_s,
    'questions', (select jsonb_agg(jsonb_build_object('q', q->>'q', 'options', q->'options') order by i) from jsonb_array_elements(x.questions) with ordinality as t(q, i)));
end $$;
grant execute on function public.ha_eclass_exam_get(bigint) to authenticated;

create or replace function public.ha_eclass_exam_submit(p_exam bigint, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare x public.ha_eclass_exams; a public.ha_eclass_attempts; sc int := 0; i int; n int; e public.ha_eclasses; nm text;
begin
  select * into x from public.ha_eclass_exams where id = p_exam;
  if not found or public.ha_eclass_role(x.class_id) is distinct from 'student' then raise exception 'Not allowed'; end if;
  select * into a from public.ha_eclass_attempts where exam_id = p_exam and user_id = auth.uid() for update;
  if not found then raise exception 'ابدي الامتحان أولاً'; end if;
  if a.submitted_at is not null then return jsonb_build_object('score', a.score, 'total', a.total); end if;
  n := jsonb_array_length(x.questions);
  -- مهلة دقيقة زيادة للنت
  if now() > a.started_at + make_interval(mins => x.minutes + 1) then p_answers := coalesce(p_answers, '[]'::jsonb); end if;
  for i in 0..n - 1 loop
    if jsonb_typeof(p_answers->i) = 'number' and (p_answers->>i)::int = (x.questions->i->>'answer')::int then sc := sc + 1; end if;
  end loop;
  update public.ha_eclass_attempts set answers = coalesce(p_answers, '[]'::jsonb), score = sc, total = n, submitted_at = now() where exam_id = p_exam and user_id = auth.uid();
  return jsonb_build_object('score', sc, 'total', n);
end $$;
grant execute on function public.ha_eclass_exam_submit(bigint, jsonb) to authenticated;

-- ===== الشجرة الأساسية (مرة وحدة) =====
do $$
declare st bigint; g bigint; b bigint; gname text; i int;
  prim text[] := array['الأول الابتدائي','الثاني الابتدائي','الثالث الابتدائي','الرابع الابتدائي','الخامس الابتدائي','السادس الابتدائي'];
  mid text[] := array['الأول المتوسط','الثاني المتوسط','الثالث المتوسط'];
  prep text[] := array['الرابع الإعدادي','الخامس الإعدادي','السادس الإعدادي'];
  short text[];
  s text;
begin
  if exists (select 1 from public.ha_edu_nodes) then return; end if;
  -- الابتدائية
  insert into public.ha_edu_nodes(kind, name, lib_name, icon, sort) values ('stage', 'الابتدائية', 'ابتدائي', '🏫', 1) returning id into st;
  short := array['الأول','الثاني','الثالث','الرابع','الخامس','السادس'];
  for i in 1..6 loop
    insert into public.ha_edu_nodes(parent_id, kind, name, lib_name, icon, sort) values (st, 'grade', short[i] || ' ابتدائي', prim[i], '📗', i) returning id into g;
    foreach s in array (case when i <= 3 then array['التربية الإسلامية','القراءة العربية','اللغة الإنكليزية','الرياضيات','العلوم']
                             else array['التربية الإسلامية','اللغة العربية','اللغة الإنكليزية','الرياضيات','العلوم','الاجتماعيات'] end) loop
      insert into public.ha_edu_subjects(node_id, name, icon, sort) values (g, s,
        case s when 'التربية الإسلامية' then '☪️' when 'الرياضيات' then '➗' when 'اللغة الإنكليزية' then '🔤' when 'العلوم' then '🔬' when 'الاجتماعيات' then '🌍' else '✍️' end,
        (select coalesce(max(sort), 0) + 1 from public.ha_edu_subjects where node_id = g));
    end loop;
  end loop;
  -- المتوسطة
  insert into public.ha_edu_nodes(kind, name, lib_name, icon, sort) values ('stage', 'المتوسطة', 'متوسط', '🏫', 2) returning id into st;
  short := array['الأول','الثاني','الثالث'];
  for i in 1..3 loop
    insert into public.ha_edu_nodes(parent_id, kind, name, lib_name, icon, sort) values (st, 'grade', short[i] || ' متوسط', mid[i], '📘', i) returning id into g;
    foreach s in array array['التربية الإسلامية','اللغة العربية','اللغة الإنكليزية','الرياضيات','الفيزياء','الكيمياء','الأحياء','الاجتماعيات'] loop
      insert into public.ha_edu_subjects(node_id, name, icon, sort) values (g, s,
        case s when 'التربية الإسلامية' then '☪️' when 'الرياضيات' then '➗' when 'اللغة الإنكليزية' then '🔤' when 'الفيزياء' then '⚛️' when 'الكيمياء' then '🧪' when 'الأحياء' then '🧬' when 'الاجتماعيات' then '🌍' else '✍️' end,
        (select coalesce(max(sort), 0) + 1 from public.ha_edu_subjects where node_id = g));
    end loop;
  end loop;
  -- الإعدادية (علمي، أدبي، مهني، متميزين)
  insert into public.ha_edu_nodes(kind, name, lib_name, icon, sort) values ('stage', 'الإعدادية', 'إعدادي', '🎓', 3) returning id into st;
  short := array['الرابع','الخامس','السادس'];
  for i in 1..3 loop
    insert into public.ha_edu_nodes(parent_id, kind, name, lib_name, icon, sort) values (st, 'grade', short[i] || ' الإعدادي', prep[i], '📙', i) returning id into g;
    insert into public.ha_edu_nodes(parent_id, kind, name, lib_name, icon, sort) values (g, 'branch', 'العلمي', 'علمي', '🔬', 1) returning id into b;
    foreach s in array array['التربية الإسلامية','اللغة العربية','اللغة الإنكليزية','الرياضيات','الفيزياء','الكيمياء','الأحياء'] loop
      insert into public.ha_edu_subjects(node_id, name, icon, sort) values (b, s,
        case s when 'التربية الإسلامية' then '☪️' when 'الرياضيات' then '➗' when 'اللغة الإنكليزية' then '🔤' when 'الفيزياء' then '⚛️' when 'الكيمياء' then '🧪' when 'الأحياء' then '🧬' else '✍️' end,
        (select coalesce(max(sort), 0) + 1 from public.ha_edu_subjects where node_id = b));
    end loop;
    insert into public.ha_edu_nodes(parent_id, kind, name, lib_name, icon, sort) values (g, 'branch', 'الأدبي', 'أدبي', '📖', 2) returning id into b;
    foreach s in array array['التربية الإسلامية','اللغة العربية','اللغة الإنكليزية','الرياضيات','التاريخ','الجغرافية','الاقتصاد'] loop
      insert into public.ha_edu_subjects(node_id, name, icon, sort) values (b, s,
        case s when 'التربية الإسلامية' then '☪️' when 'الرياضيات' then '➗' when 'اللغة الإنكليزية' then '🔤' when 'التاريخ' then '🏛️' when 'الجغرافية' then '🌍' when 'الاقتصاد' then '📊' else '✍️' end,
        (select coalesce(max(sort), 0) + 1 from public.ha_edu_subjects where node_id = b));
    end loop;
    insert into public.ha_edu_nodes(parent_id, kind, name, lib_name, icon, sort) values (g, 'branch', 'المهني', 'مهني', '🛠️', 3);
    insert into public.ha_edu_nodes(parent_id, kind, name, lib_name, icon, sort) values (g, 'branch', 'المتميزين', 'متميزين', '⭐', 4);
  end loop;
end $$;

do $$ begin
  if to_regproc('public.ha_audit_trg') is not null then
    execute 'drop trigger if exists ha_audit on public.ha_edu_nodes';
    execute 'create trigger ha_audit after insert or update or delete on public.ha_edu_nodes for each row execute function public.ha_audit_trg(''all'')';
    execute 'drop trigger if exists ha_audit on public.ha_edu_subjects';
    execute 'create trigger ha_audit after insert or update or delete on public.ha_edu_subjects for each row execute function public.ha_audit_trg(''all'')';
  end if;
end $$;

-- طلبات التفعيل: يبين إذا الطالب جاي من دعوة صف
create or replace function public.ha_invite_label(p_code text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v text; c text := upper(btrim(coalesce(p_code, '')));
begin
  if c = '' then return null; end if;
  begin select '🤝 ' || public.ha_biz_label(kind) || ': ' || name into v from public.ha_biz where code = c; exception when others then null; end;
  if v is not null then return v; end if;
  begin select '👷 موظف عند: ' || name into v from public.ha_biz where staff_code = c; exception when others then null; end;
  if v is not null then return v; end if;
  begin select '🏆 دوري: ' || name into v from public.ha_fleagues where code = c; exception when others then null; end;
  if v is not null then return v; end if;
  begin select '🏫 صف: ' || s.name || ' — ' || e.title into v from public.ha_eclasses e join public.ha_edu_subjects s on s.id = e.subject_id where e.code = c; exception when others then null; end;
  if v is not null then return v; end if;
  begin select '🎁 صديق: ' || coalesce(p.full_name, p.username, p.phone, '') into v from public.ha_ref_codes r left join public.profiles p on p.id = r.user_id where r.code = c; exception when others then null; end;
  return coalesce(v, '🔗 كود دعوة: ' || c);
end $$;
revoke all on function public.ha_invite_label(text) from public, anon, authenticated;

commit;
notify pgrst, 'reload schema';
