-- الدفعة 2: صفحة المستخدمين للأدمن الرئيسي (آخر اتصال، منع، حذف) + نظام الأكواد لكل الأدوار + طلبات الأكواد
-- آمن للتكرار. كل الدوال تتحقق من الأدمن الرئيسي (is_super_admin) بنفسها.

-- ───────── مساعدات ─────────
create or replace function public.ha_main_admin_check() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not coalesce(public.is_super_admin(), false) then
    raise exception 'هاي الصفحة للأدمن الرئيسي فقط';
  end if;
end $$;
revoke all on function public.ha_main_admin_check() from public, anon;
grant execute on function public.ha_main_admin_check() to authenticated;

-- إشعار آمن: إذا دالة الإشعارات مو موجودة ما يوكف شي
create or replace function public.ha_try_notify(p_user uuid, p_title text, p_body text, p_dep text default 'general') returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_user is null then
    begin perform public.ha_notify_super_admins(p_title, p_body, p_dep); exception when others then null; end;
  else
    begin perform public.ha_safe_notify_user(p_user, p_title, p_body, p_dep); exception when others then null; end;
  end if;
end $$;
revoke all on function public.ha_try_notify(uuid, text, text, text) from public, anon, authenticated;

create table if not exists public.ha_admin_audit (
  id bigserial primary key,
  admin_id uuid,
  action text not null,
  target uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.ha_admin_audit enable row level security;
drop policy if exists ha_admin_audit_read on public.ha_admin_audit;
create policy ha_admin_audit_read on public.ha_admin_audit for select to authenticated using (coalesce(public.is_super_admin(), false));

-- ───────── الباقات والأكواد ─────────
create table if not exists public.ha_plan_settings (
  kind text primary key,
  label text not null,
  icon text not null default '🎟️',
  benefit text not null default '',
  required boolean not null default false,  -- إذا true: بدون باقة فعّالة ما يكدر يستقبل طلبات
  sort int not null default 0
);
insert into public.ha_plan_settings(kind, label, icon, benefit, sort) values
  ('student', 'باقة الطالب', '🎓', 'تحويل ملفات بلا حدود وبدون إعلانات', 1),
  ('driver', 'باقة السائق', '🚕', 'استقبال طلبات النقل والتوصيل', 2),
  ('seller', 'باقة البائع', '🛍️', 'نشر المنتجات واستقبال الطلبات', 3),
  ('service_provider', 'باقة الفني / مقدم الخدمة', '🛠️', 'استقبال طلبات الخدمات', 4),
  ('teacher', 'باقة المدرس', '👨‍🏫', 'نشر الدروس واستقبال الطلاب', 5),
  ('rental', 'باقة الإيجارات', '🏠', 'نشر إعلانات الإيجار', 6),
  ('premium', 'باقة بلا إعلانات', '⭐', 'التطبيق كله بدون إعلانات', 7)
on conflict (kind) do update set label = excluded.label, icon = excluded.icon, benefit = excluded.benefit, sort = excluded.sort;
alter table public.ha_plan_settings enable row level security;
drop policy if exists ha_plan_settings_read on public.ha_plan_settings;
create policy ha_plan_settings_read on public.ha_plan_settings for select using (true);
grant select on public.ha_plan_settings to anon, authenticated;

create table if not exists public.ha_user_plans (
  user_id uuid not null,
  kind text not null references public.ha_plan_settings(kind) on update cascade,
  active_until timestamptz not null,
  source text,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);
alter table public.ha_user_plans enable row level security;
drop policy if exists ha_user_plans_read on public.ha_user_plans;
create policy ha_user_plans_read on public.ha_user_plans for select to authenticated
  using (user_id = auth.uid() or coalesce(public.is_super_admin(), false));
grant select on public.ha_user_plans to authenticated;

create table if not exists public.ha_access_codes (
  id bigserial primary key,
  code text not null unique,
  kind text not null references public.ha_plan_settings(kind) on update cascade,
  days int not null check (days between 1 and 3650),
  max_uses int not null default 1 check (max_uses between 1 and 10000),
  used_count int not null default 0,
  note text check (char_length(note) <= 200),
  is_active boolean not null default true,
  expires_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now()
);
create table if not exists public.ha_access_code_uses (
  id bigserial primary key,
  code_id bigint not null references public.ha_access_codes(id) on delete cascade,
  user_id uuid not null,
  used_at timestamptz not null default now(),
  unique (code_id, user_id)
);
alter table public.ha_access_codes enable row level security;
alter table public.ha_access_code_uses enable row level security;
-- ماكو قراءة مباشرة: كلشي عن طريق الدوال

create table if not exists public.ha_code_requests (
  id bigserial primary key,
  user_id uuid not null,
  kind text not null references public.ha_plan_settings(kind) on update cascade,
  days int not null default 30 check (days between 1 and 3650),
  note text check (char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  admin_note text check (char_length(admin_note) <= 300),
  reviewed_by uuid,
  reviewed_at timestamptz,
  conversation_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists ha_code_requests_status_idx on public.ha_code_requests(status, created_at desc);
alter table public.ha_code_requests enable row level security;
drop policy if exists ha_code_requests_read on public.ha_code_requests;
create policy ha_code_requests_read on public.ha_code_requests for select to authenticated
  using (user_id = auth.uid() or coalesce(public.is_super_admin(), false));
grant select on public.ha_code_requests to authenticated;

-- تمديد باقة (يبدي من نهاية الباقة الحالية إذا بعدها فعّالة)
create or replace function public.ha_plan_extend(p_user uuid, p_kind text, p_days int, p_source text) returns timestamptz
language plpgsql security definer set search_path = public, pg_temp as $$
declare u timestamptz;
begin
  insert into public.ha_user_plans(user_id, kind, active_until, source)
    values (p_user, p_kind, now() + make_interval(days => p_days), p_source)
  on conflict (user_id, kind) do update
    set active_until = greatest(public.ha_user_plans.active_until, now()) + make_interval(days => p_days),
        source = excluded.source, updated_at = now()
  returning active_until into u;
  return u;
end $$;
revoke all on function public.ha_plan_extend(uuid, text, int, text) from public, anon, authenticated;

-- هل الباقة فعّالة؟ إذا الباقة مو إجبارية يرجّع true دائماً
create or replace function public.ha_plan_active(p_kind text, p_user uuid default null) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select not s.required from public.ha_plan_settings s where s.kind = p_kind), true)
      or exists (select 1 from public.ha_user_plans p where p.user_id = coalesce(p_user, auth.uid()) and p.kind = p_kind and p.active_until > now());
$$;
grant execute on function public.ha_plan_active(text, uuid) to authenticated;

create or replace function public.ha_my_plans() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'kind', s.kind, 'label', s.label, 'icon', s.icon, 'benefit', s.benefit, 'required', s.required,
    'active_until', p.active_until, 'active', coalesce(p.active_until > now(), false),
    'pending', exists (select 1 from public.ha_code_requests r where r.user_id = auth.uid() and r.kind = s.kind and r.status = 'pending')
  ) order by s.sort), '[]'::jsonb)
  from public.ha_plan_settings s
  left join public.ha_user_plans p on p.kind = s.kind and p.user_id = auth.uid();
$$;
grant execute on function public.ha_my_plans() to authenticated;

-- حروف واضحة بدون 0/O و 1/I/L حتى ما يغلط بيها أحد
create or replace function public.ha_code_chunk(n int) returns text
language plpgsql volatile set search_path = public, pg_temp as $$
declare a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; b bytea := uuid_send(gen_random_uuid()); r text := ''; i int;
begin
  for i in 0..n-1 loop r := r || substr(a, (get_byte(b, i) % 31) + 1, 1); end loop;
  return r;
end $$;
revoke all on function public.ha_code_chunk(int) from public, anon, authenticated;

-- الأدمن الرئيسي يولّد أكواد
create or replace function public.ha_code_generate(p_kind text, p_days int, p_count int default 1, p_max_uses int default 1,
  p_note text default null, p_valid_days int default 90) returns text[]
language plpgsql security definer set search_path = public, pg_temp as $$
declare out text[] := '{}'; c text; i int; pre text;
begin
  perform public.ha_main_admin_check();
  if not exists (select 1 from public.ha_plan_settings where kind = p_kind) then raise exception 'نوع الكود غير معروف'; end if;
  if coalesce(p_count,0) not between 1 and 200 then raise exception 'العدد من 1 إلى 200'; end if;
  pre := upper(left(case p_kind when 'service_provider' then 'SRV' when 'student' then 'STD' when 'driver' then 'DRV'
          when 'seller' then 'SEL' when 'teacher' then 'TCH' when 'rental' then 'RNT' else 'VIP' end, 3));
  for i in 1..p_count loop
    loop
      c := pre || '-' || public.ha_code_chunk(4) || '-' || public.ha_code_chunk(4);
      exit when char_length(c) = 13 and not exists (select 1 from public.ha_access_codes where code = c);
    end loop;
    insert into public.ha_access_codes(code, kind, days, max_uses, note, expires_at, created_by)
      values (c, p_kind, p_days, greatest(coalesce(p_max_uses,1),1), nullif(btrim(coalesce(p_note,'')),''),
              case when coalesce(p_valid_days,0) > 0 then now() + make_interval(days => p_valid_days) end, auth.uid());
    out := out || c;
  end loop;
  insert into public.ha_admin_audit(admin_id, action, detail)
    values (auth.uid(), 'codes_generate', jsonb_build_object('kind', p_kind, 'days', p_days, 'count', p_count));
  return out;
end $$;
grant execute on function public.ha_code_generate(text, int, int, int, text, int) to authenticated;

-- المستخدم يفعّل كود
create or replace function public.ha_code_redeem(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); r public.ha_access_codes; u timestamptz; s public.ha_plan_settings; t text;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  t := upper(regexp_replace(coalesce(p_code,''), '\s', '', 'g'));
  select * into r from public.ha_access_codes where code = t for update;
  if r.id is null then raise exception 'الكود غلط، تأكد منه'; end if;
  if not r.is_active then raise exception 'هذا الكود موقوف'; end if;
  if r.expires_at is not null and r.expires_at < now() then raise exception 'هذا الكود منتهي'; end if;
  if exists (select 1 from public.ha_access_code_uses where code_id = r.id and user_id = me) then raise exception 'استعملت هذا الكود قبل'; end if;
  if r.used_count >= r.max_uses then raise exception 'هذا الكود مستعمل'; end if;
  insert into public.ha_access_code_uses(code_id, user_id) values (r.id, me);
  update public.ha_access_codes set used_count = used_count + 1 where id = r.id;
  u := public.ha_plan_extend(me, r.kind, r.days, 'code:' || r.code);
  select * into s from public.ha_plan_settings where kind = r.kind;
  perform public.ha_try_notify(null, '🎟️ تفعيل كود', coalesce(public.ha_chat_profile(me)->>'name','مستخدم') || ' فعّل ' || s.label || ' (' || r.days || ' يوم)', 'general');
  return jsonb_build_object('kind', r.kind, 'label', s.label, 'icon', s.icon, 'benefit', s.benefit, 'days', r.days, 'active_until', u);
end $$;
grant execute on function public.ha_code_redeem(text) to authenticated;

create or replace function public.ha_admin_codes(p_kind text default null, p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.ha_main_admin_check();
  return coalesce((select jsonb_agg(x order by (x->>'id')::bigint desc) from (
    select jsonb_build_object('id', c.id, 'code', c.code, 'kind', c.kind, 'days', c.days, 'max_uses', c.max_uses,
      'used_count', c.used_count, 'note', c.note, 'is_active', c.is_active, 'expires_at', c.expires_at, 'created_at', c.created_at,
      'uses', coalesce((select jsonb_agg(jsonb_build_object('user_id', u.user_id, 'used_at', u.used_at,
                 'name', coalesce(p.full_name, p.username, 'مستخدم'), 'phone', p.phone) order by u.used_at desc)
               from public.ha_access_code_uses u left join public.profiles p on p.id = u.user_id where u.code_id = c.id), '[]'::jsonb)) x
    from public.ha_access_codes c
    where p_kind is null or p_kind = '' or c.kind = p_kind
    order by c.id desc limit least(coalesce(p_limit,100), 500)) q), '[]'::jsonb);
end $$;
grant execute on function public.ha_admin_codes(text, int) to authenticated;

create or replace function public.ha_code_set_active(p_id bigint, p_active boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.ha_main_admin_check();
  update public.ha_access_codes set is_active = coalesce(p_active, false) where id = p_id;
end $$;
grant execute on function public.ha_code_set_active(bigint, boolean) to authenticated;

create or replace function public.ha_plan_settings_set(p_kind text, p_required boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.ha_main_admin_check();
  update public.ha_plan_settings set required = coalesce(p_required, false) where kind = p_kind;
  insert into public.ha_admin_audit(admin_id, action, detail) values (auth.uid(), 'plan_required', jsonb_build_object('kind', p_kind, 'required', p_required));
end $$;
grant execute on function public.ha_plan_settings_set(text, boolean) to authenticated;

-- الأدمن يعطي باقة مباشرة لمستخدم (أو يشيلها بـ 0 يوم)
create or replace function public.ha_admin_plan_set(p_user uuid, p_kind text, p_days int) returns timestamptz
language plpgsql security definer set search_path = public, pg_temp as $$
declare u timestamptz; s public.ha_plan_settings;
begin
  perform public.ha_main_admin_check();
  select * into s from public.ha_plan_settings where kind = p_kind;
  if s.kind is null then raise exception 'نوع الباقة غير معروف'; end if;
  if coalesce(p_days,0) <= 0 then
    delete from public.ha_user_plans where user_id = p_user and kind = p_kind;
  else
    u := public.ha_plan_extend(p_user, p_kind, p_days, 'admin');
    perform public.ha_try_notify(p_user, s.icon || ' تفعّلت ' || s.label, 'الإدارة فعّلت إلك ' || s.label || ' لمدة ' || p_days || ' يوم. ' || s.benefit, 'general');
  end if;
  insert into public.ha_admin_audit(admin_id, action, target, detail) values (auth.uid(), 'plan_set', p_user, jsonb_build_object('kind', p_kind, 'days', p_days));
  return u;
end $$;
grant execute on function public.ha_admin_plan_set(uuid, text, int) to authenticated;

-- المستخدم يطلب باقة: يوصل إشعار للأدمن ورسالة بمحادثة الدعم فيها قبول/رفض
create or replace function public.ha_code_request(p_kind text, p_days int default 30, p_note text default null) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); rid bigint; cid uuid; s public.ha_plan_settings; nm text;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  select * into s from public.ha_plan_settings where kind = p_kind;
  if s.kind is null then raise exception 'نوع الباقة غير معروف'; end if;
  if exists (select 1 from public.ha_code_requests where user_id = me and kind = p_kind and status = 'pending') then
    raise exception 'عندك طلب بعده ينتظر الموافقة';
  end if;
  if (select count(*) from public.ha_code_requests where user_id = me and created_at > now() - interval '1 day') >= 5 then
    raise exception 'وصلت حد الطلبات اليوم';
  end if;
  begin cid := public.ha_chat_open_support(); exception when others then cid := null; end;
  insert into public.ha_code_requests(user_id, kind, days, note, conversation_id)
    values (me, p_kind, greatest(least(coalesce(p_days,30), 365), 1), nullif(btrim(coalesce(p_note,'')),''), cid) returning id into rid;
  nm := coalesce(public.ha_chat_profile(me)->>'name', 'مستخدم');
  if cid is not null then
    insert into public.ha_chat_messages(conversation_id, sender_id, kind, body, meta)
      values (cid, me, 'text', s.icon || ' طلب ' || s.label || ' لمدة ' || greatest(least(coalesce(p_days,30),365),1) || ' يوم'
                || coalesce(E'\n' || nullif(btrim(coalesce(p_note,'')),''), ''),
              jsonb_build_object('type', 'code_request', 'request_id', rid, 'kind', p_kind, 'days', p_days));
    update public.ha_chat_conversations set last_message_at = now(), last_message_id = currval('public.ha_chat_messages_id_seq') where id = cid;
  end if;
  perform public.ha_try_notify(null, '🎟️ طلب باقة جديد', nm || ' يطلب ' || s.label || '. افتح الرسائل أو صفحة الأكواد للقبول أو الرفض.', 'general');
  return rid;
end $$;
grant execute on function public.ha_code_request(text, int, text) to authenticated;

create or replace function public.ha_code_review(p_id bigint, p_accept boolean, p_days int default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.ha_code_requests; s public.ha_plan_settings; u timestamptz; d int;
begin
  perform public.ha_main_admin_check();
  select * into r from public.ha_code_requests where id = p_id for update;
  if r.id is null then raise exception 'الطلب غير موجود'; end if;
  if r.status <> 'pending' then return jsonb_build_object('status', r.status, 'already', true); end if;
  select * into s from public.ha_plan_settings where kind = r.kind;
  d := greatest(coalesce(p_days, r.days), 1);
  if p_accept then
    u := public.ha_plan_extend(r.user_id, r.kind, d, 'request:' || r.id);
  end if;
  update public.ha_code_requests set status = case when p_accept then 'accepted' else 'rejected' end,
    admin_note = nullif(btrim(coalesce(p_note,'')),''), reviewed_by = auth.uid(), reviewed_at = now() where id = r.id;
  if r.conversation_id is not null then
    insert into public.ha_chat_messages(conversation_id, sender_id, kind, body, meta)
      values (r.conversation_id, auth.uid(), 'text',
        case when p_accept then '✅ تم قبول طلبك وتفعيل ' || s.label || ' لمدة ' || d || ' يوم. ' || s.benefit
             else '❌ تم رفض طلب ' || s.label || coalesce('. السبب: ' || nullif(btrim(coalesce(p_note,'')),''), '') end,
        jsonb_build_object('type', 'code_review', 'request_id', r.id, 'accepted', p_accept));
    update public.ha_chat_conversations set last_message_at = now(), last_message_id = currval('public.ha_chat_messages_id_seq') where id = r.conversation_id;
  end if;
  perform public.ha_try_notify(r.user_id,
    case when p_accept then s.icon || ' تفعّلت ' || s.label else 'طلب ' || s.label end,
    case when p_accept then 'تم قبول طلبك لمدة ' || d || ' يوم. ' || s.benefit else 'تم رفض الطلب' || coalesce(': ' || nullif(btrim(coalesce(p_note,'')),''), '.') end,
    'general');
  insert into public.ha_admin_audit(admin_id, action, target, detail)
    values (auth.uid(), 'code_request_review', r.user_id, jsonb_build_object('request', r.id, 'accept', p_accept, 'days', d));
  return jsonb_build_object('status', case when p_accept then 'accepted' else 'rejected' end, 'active_until', u);
end $$;
grant execute on function public.ha_code_review(bigint, boolean, int, text) to authenticated;

create or replace function public.ha_admin_code_requests(p_status text default 'pending') returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.ha_main_admin_check();
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'user_id', r.user_id, 'kind', r.kind, 'days', r.days, 'note', r.note,
      'status', r.status, 'admin_note', r.admin_note, 'created_at', r.created_at, 'reviewed_at', r.reviewed_at,
      'name', coalesce(p.full_name, p.username, 'مستخدم'), 'phone', p.phone) order by r.created_at desc)
    from (select * from public.ha_code_requests where status = coalesce(nullif(p_status,''), status) order by created_at desc limit 200) r
    left join public.profiles p on p.id = r.user_id), '[]'::jsonb);
end $$;
grant execute on function public.ha_admin_code_requests(text) to authenticated;

-- ───────── صفحة المستخدمين ─────────
create or replace function public.ha_admin_users_summary() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.ha_main_admin_check();
  return jsonb_build_object(
    'total', (select count(*) from auth.users where deleted_at is null and not coalesce(is_anonymous,false)),
    'online', (select count(*) from public.profiles where last_seen_at > now() - interval '10 minutes'),
    'today', (select count(*) from public.profiles where last_seen_at > now() - interval '24 hours'),
    'new_week', (select count(*) from auth.users where deleted_at is null and created_at > now() - interval '7 days' and not coalesce(is_anonymous,false)),
    'banned', (select count(*) from auth.users where deleted_at is null and banned_until > now()),
    'pending_codes', (select count(*) from public.ha_code_requests where status = 'pending'));
end $$;
grant execute on function public.ha_admin_users_summary() to authenticated;

create or replace function public.ha_admin_users(p_q text default '', p_filter text default 'all', p_limit int default 40, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare t text := lower(btrim(coalesce(p_q,''))); d text := regexp_replace(coalesce(p_q,''), '\D', '', 'g');
begin
  perform public.ha_main_admin_check();
  if d like '07%' then d := '964' || substr(d, 2); elsif d like '09%' then d := '98' || substr(d, 2); end if;
  return (with base as (
    select u.id, u.created_at, u.last_sign_in_at, u.banned_until, p.last_seen_at,
      coalesce(p.full_name, u.raw_user_meta_data->>'full_name', '') as full_name, p.username,
      coalesce(p.phone, u.phone, u.raw_user_meta_data->>'phone') as phone, p.governorate, p.account_type, p.avatar_url
    from auth.users u left join public.profiles p on p.id = u.id
    where u.deleted_at is null and not coalesce(u.is_anonymous, false)
      and (t = '' or lower(coalesce(p.full_name,'')) like '%' || t || '%' or lower(coalesce(p.username,'')) like '%' || t || '%'
           or (char_length(d) >= 4 and coalesce(p.phone, u.phone, '') like '%' || d || '%'))
      and case coalesce(p_filter,'all')
            when 'online' then p.last_seen_at > now() - interval '10 minutes'
            when 'today' then p.last_seen_at > now() - interval '24 hours'
            when 'new' then u.created_at > now() - interval '7 days'
            when 'banned' then u.banned_until > now()
            when 'admins' then exists (select 1 from public.app_admins a where a.user_id = u.id and a.is_active)
            else true end)
  select jsonb_build_object('total', (select count(*) from base), 'rows', coalesce((select jsonb_agg(jsonb_build_object(
      'id', b.id, 'name', nullif(b.full_name,''), 'username', b.username, 'phone', b.phone, 'governorate', b.governorate,
      'account_type', b.account_type, 'avatar_url', b.avatar_url, 'created_at', b.created_at,
      'last_sign_in_at', b.last_sign_in_at, 'last_seen_at', b.last_seen_at,
      'banned_until', case when b.banned_until > now() then b.banned_until end,
      'is_admin', exists (select 1 from public.app_admins a where a.user_id = b.id and a.is_active),
      'is_main_admin', exists (select 1 from public.app_admins a where a.user_id = b.id and a.is_active and a.is_super_admin),
      'plans', coalesce((select jsonb_agg(jsonb_build_object('kind', pl.kind, 'active_until', pl.active_until))
                from public.ha_user_plans pl where pl.user_id = b.id and pl.active_until > now()), '[]'::jsonb)
    ) order by coalesce(b.last_seen_at, b.last_sign_in_at, b.created_at) desc nulls last)
    from (select * from base order by coalesce(last_seen_at, last_sign_in_at, created_at) desc nulls last
          limit least(coalesce(p_limit,40), 200) offset greatest(coalesce(p_offset,0), 0)) b), '[]'::jsonb)));
end $$;
grant execute on function public.ha_admin_users(text, text, int, int) to authenticated;

-- منع: p_days = 0 يشيل المنع، -1 للأبد، غير ذلك عدد الأيام
create or replace function public.ha_admin_user_ban(p_user uuid, p_days int, p_reason text default null) returns timestamptz
language plpgsql security definer set search_path = public, pg_temp as $$
declare u timestamptz;
begin
  perform public.ha_main_admin_check();
  if p_user = auth.uid() then raise exception 'ما تكدر تمنع نفسك'; end if;
  if exists (select 1 from public.app_admins a where a.user_id = p_user and a.is_active and a.is_super_admin) then
    raise exception 'ما ينمنع الأدمن الرئيسي';
  end if;
  u := case when coalesce(p_days,0) = 0 then null
            when p_days < 0 then now() + interval '100 years'
            else now() + make_interval(days => least(p_days, 36500)) end;
  update auth.users set banned_until = u, updated_at = now() where id = p_user and deleted_at is null;
  if not found then raise exception 'الحساب غير موجود'; end if;
  if u is not null then
    update auth.refresh_tokens set revoked = true, updated_at = now() - interval '1 minute' where user_id = p_user and not revoked;
    begin delete from auth.sessions where user_id = p_user; exception when others then null; end;
  end if;
  insert into public.ha_admin_audit(admin_id, action, target, detail)
    values (auth.uid(), case when u is null then 'unban' else 'ban' end, p_user, jsonb_build_object('days', p_days, 'reason', p_reason));
  return u;
end $$;
grant execute on function public.ha_admin_user_ban(uuid, int, text) to authenticated;

-- حذف: يقفل الحساب للأبد ويحرر الرقم حتى ينسجل بيه من جديد. البيانات القديمة تبقى بدون اسم ورقم.
create or replace function public.ha_admin_user_delete(p_user uuid, p_confirm text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.ha_main_admin_check();
  if btrim(coalesce(p_confirm,'')) <> 'حذف' then raise exception 'اكتب كلمة حذف للتأكيد'; end if;
  if p_user = auth.uid() then raise exception 'ما تكدر تحذف حسابك من هنا'; end if;
  if exists (select 1 from public.app_admins a where a.user_id = p_user and a.is_active) then
    raise exception 'هذا حساب أدمن، شيل صلاحيته أول';
  end if;
  update auth.users set deleted_at = now(), banned_until = now() + interval '100 years',
    email = 'deleted+' || replace(id::text,'-','') || '@ha.local', phone = null,
    raw_user_meta_data = jsonb_build_object('deleted', true), updated_at = now()
  where id = p_user and deleted_at is null;
  if not found then raise exception 'الحساب غير موجود'; end if;
  begin delete from auth.identities where user_id = p_user; exception when others then null; end;
  update auth.refresh_tokens set revoked = true, updated_at = now() - interval '1 minute' where user_id = p_user;
  begin delete from auth.sessions where user_id = p_user; exception when others then null; end;
  begin
    update public.profiles set full_name = 'حساب محذوف', phone = null, username = null, avatar_url = null where id = p_user;
  exception when others then
    update public.profiles set full_name = 'حساب محذوف', avatar_url = null where id = p_user;
  end;
  begin delete from public.push_tokens where user_id = p_user; exception when others then null; end;
  insert into public.ha_admin_audit(admin_id, action, target) values (auth.uid(), 'delete', p_user);
end $$;
grant execute on function public.ha_admin_user_delete(uuid, text) to authenticated;

-- عدّادات لوحة الإدارة (الأحمر): كل رقم إذا الجدول موجود
create or replace function public.ha_admin_pending_counts() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb := '{}'::jsonb; n bigint;
begin
  if auth.uid() is null or not (coalesce(public.is_super_admin(), false)
     or exists (select 1 from public.app_admins a where a.user_id = auth.uid() and a.is_active)) then
    return out;
  end if;
  begin select count(*) into n from public.ha_code_requests where status = 'pending'; out := out || jsonb_build_object('codes', n); exception when others then null; end;
  begin select count(*) into n from public.user_suggestions where status = 'new'; out := out || jsonb_build_object('suggestions', n); exception when others then null; end;
  begin select count(*) into n from public.transport_profiles where status = 'pending'; out := out || jsonb_build_object('transport', n); exception when others then null; end;
  begin execute 'select count(*) from public.marketplace_applications where status = ''pending''' into n; out := out || jsonb_build_object('marketplace', n); exception when others then null; end;
  begin execute 'select count(*) from public.shop_businesses where status = ''pending''' into n; out := out || jsonb_build_object('shop', n); exception when others then null; end;
  begin execute 'select count(*) from public.profiles where account_type = ''employee'' and coalesce(employee_status,''pending'') = ''pending''' into n; out := out || jsonb_build_object('employees', n); exception when others then null; end;
  begin execute 'select count(*) from public.study_access_requests where status = ''pending''' into n; out := out || jsonb_build_object('study', n); exception when others then null; end;
  begin execute 'select count(*) from public.ha_chat_conversations c where c.kind = ''support'' and c.last_message_at > now() - interval ''3 days''' into n; out := out || jsonb_build_object('support', n); exception when others then null; end;
  return out;
end $$;
grant execute on function public.ha_admin_pending_counts() to authenticated;

notify pgrst, 'reload schema';
