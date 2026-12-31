-- 2026-12-31: «زبائني» و«موظفيني» و«حساباتي»: كل شغيل (متجر، تكسي، خط، فني، رياضة، مدرّس، ألعاب) يدعو زبائنه وموظفيه برابط/كود،
-- ويمسك دفتر ديون لكل زبون، ويبعث أخبار لزبائنه. الزبون يشوف حساباته عند كل المتعاملين وياه ويسدّد من المحفظة.
begin;
set local lock_timeout = '15s';

create table if not exists public.ha_biz (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  kind text not null check (kind in ('shop', 'taxi', 'delivery', 'line', 'service', 'sports', 'teacher', 'games')),
  name text not null,
  code text not null unique,
  staff_code text not null unique,
  created_at timestamptz not null default now(),
  unique (owner_id, kind)
);
create table if not exists public.ha_biz_customers (
  biz_id uuid not null references public.ha_biz(id) on delete cascade,
  user_id uuid not null,
  status text not null default 'active' check (status in ('active', 'left')),
  via text not null default 'link',
  joined_at timestamptz not null default now(),
  primary key (biz_id, user_id)
);
create index if not exists ha_biz_customers_user on public.ha_biz_customers(user_id);
create table if not exists public.ha_biz_staff (
  biz_id uuid not null references public.ha_biz(id) on delete cascade,
  user_id uuid not null,
  status text not null default 'pending' check (status in ('pending', 'active', 'stopped')),
  title text,
  perms jsonb not null default '{"customers": true, "ledger": false, "chat": true, "posts": false}'::jsonb,
  joined_at timestamptz not null default now(),
  primary key (biz_id, user_id)
);
create index if not exists ha_biz_staff_user on public.ha_biz_staff(user_id);
create table if not exists public.ha_ledger (
  id bigserial primary key,
  biz_id uuid not null references public.ha_biz(id) on delete cascade,
  customer_id uuid not null,
  amount bigint not null,          -- + دين على الزبون / - دفعة
  kind text not null check (kind in ('debt', 'payment', 'wallet')),
  note text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists ha_ledger_bc on public.ha_ledger(biz_id, customer_id, id desc);
create table if not exists public.ha_biz_posts (
  id bigserial primary key,
  biz_id uuid not null references public.ha_biz(id) on delete cascade,
  body text not null check (char_length(body) between 2 and 600),
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists ha_biz_posts_b on public.ha_biz_posts(biz_id, id desc);
create table if not exists public.ha_biz_reminders (biz_id uuid not null, customer_id uuid not null, at timestamptz not null default now(), primary key (biz_id, customer_id));
alter table public.ha_biz enable row level security;
alter table public.ha_biz_customers enable row level security;
alter table public.ha_biz_staff enable row level security;
alter table public.ha_ledger enable row level security;
alter table public.ha_biz_posts enable row level security;
alter table public.ha_biz_reminders enable row level security;
-- كل القراءة والكتابة من خلال الدوال تحت

create or replace function public.ha_biz_label(p_kind text) returns text language sql immutable as $$
  select case p_kind when 'shop' then 'متجر' when 'taxi' then 'تكسي' when 'delivery' then 'توصيل' when 'line' then 'خط نقل'
    when 'service' then 'خدمات وصيانة' when 'sports' then 'رياضة' when 'teacher' then 'تدريس' when 'games' then 'ألعاب' else 'شغل' end;
$$;

create or replace function public.ha_biz_newcode(p_prefix text default '') returns text
language plpgsql volatile set search_path = public, pg_temp as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text; i int;
begin
  loop
    c := p_prefix;
    for i in 1..6 loop c := c || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    exit when not exists (select 1 from public.ha_biz where code = c or staff_code = c);
  end loop;
  return c;
end $$;

-- أنواع الشغل اللي يحق للمستخدم يفتحها (حسب صلاحياته المقبولة)
create or replace function public.ha_biz_eligible(p_uid uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb := '[]'::jsonb; v text; rt text;
begin
  begin execute 'select name from public.shop_businesses where owner_user_id = $1 and coalesce(approval_status, ''approved'') = ''approved'' and coalesce(is_active, true) order by created_at limit 1' into v using p_uid;
    if v is not null then out := out || jsonb_build_object('kind', 'shop', 'name', v); end if; exception when others then null; end;
  begin execute 'select role_type from public.transport_profiles where user_id = $1 and status = ''approved''' into rt using p_uid;
    if rt is not null then out := out || jsonb_build_object('kind', case when rt = 'delivery_driver' then 'delivery' else 'taxi' end); end if; exception when others then null; end;
  begin execute 'select 1 from public.transport_directory where user_id = $1 and coalesce(is_active, true) and coalesce(status, ''approved'') = ''approved'' limit 1' into v using p_uid;
    if v is not null then out := out || jsonb_build_object('kind', 'line'); end if; exception when others then null; end;
  v := null;
  begin execute 'select coalesce(name, full_name) from public.service_providers where owner_user_id = $1 and coalesce(is_active, true) limit 1' into v using p_uid;
    if v is not null then out := out || jsonb_build_object('kind', 'service', 'name', v); end if; exception when others then null; end;
  begin
    if exists (select 1 from public.marketplace_applications where user_id = p_uid and status = 'approved' and role_type = 'service_provider') and not out @> '[{"kind":"service"}]' then out := out || jsonb_build_object('kind', 'service'); end if;
    if exists (select 1 from public.marketplace_applications where user_id = p_uid and status = 'approved' and role_type = 'sports_manager') then out := out || jsonb_build_object('kind', 'sports'); end if;
    if exists (select 1 from public.marketplace_applications where user_id = p_uid and status = 'approved' and role_type = 'games_manager') then out := out || jsonb_build_object('kind', 'games'); end if;
  exception when others then null; end;
  begin execute 'select 1 from public.study_access_profiles where user_id = $1 and role_type = ''teacher'' and coalesce(status, ''approved'') = ''approved'' limit 1' into v using p_uid;
    if v is not null and not out @> '[{"kind":"teacher"}]' then out := out || jsonb_build_object('kind', 'teacher'); end if; exception when others then null; end;
  return out;
end $$;
revoke all on function public.ha_biz_eligible(uuid) from public, anon, authenticated;

-- صلاحية: owner دائماً، الموظف الفعّال حسب perms
create or replace function public.ha_biz_can(p_biz uuid, p_perm text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.ha_biz b where b.id = p_biz and b.owner_id = auth.uid())
      or exists (select 1 from public.ha_biz_staff s where s.biz_id = p_biz and s.user_id = auth.uid() and s.status = 'active' and coalesce((s.perms->>p_perm)::boolean, false));
$$;
revoke all on function public.ha_biz_can(uuid, text) from public, anon;
grant execute on function public.ha_biz_can(uuid, text) to authenticated;

create or replace function public.ha_biz_notify(p_user uuid, p_title text, p_msg text, p_link text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.notifications(user_id, title, message, link, kind) values (p_user, p_title, p_msg, p_link, 'biz');
exception when others then null;
end $$;
revoke all on function public.ha_biz_notify(uuid, text, text, text) from public, anon, authenticated;

-- يفتح (أو يرجّع) شغل المستخدم من نوع معيّن
create or replace function public.ha_biz_ensure(p_kind text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); el jsonb; e jsonb; b public.ha_biz; nm text;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select * into b from public.ha_biz where owner_id = me and kind = p_kind;
  if found then return to_jsonb(b); end if;
  el := public.ha_biz_eligible(me);
  select x into e from jsonb_array_elements(el) x where x->>'kind' = p_kind limit 1;
  if e is null then raise exception 'ما عندك صلاحية مقبولة لهذا الشغل'; end if;
  select coalesce(nullif(e->>'name', ''), nullif(full_name, ''), username, 'شغلي') into nm from public.profiles where id = me;
  if e->>'name' is null then nm := nm || ' — ' || public.ha_biz_label(p_kind); end if;
  insert into public.ha_biz(owner_id, kind, name, code, staff_code) values (me, p_kind, left(nm, 80), public.ha_biz_newcode(), public.ha_biz_newcode('S')) returning * into b;
  return to_jsonb(b);
end $$;
grant execute on function public.ha_biz_ensure(text) to authenticated;

-- بيانات الرئيسية: شغلي (owner/staff) + حساباتي
create or replace function public.ha_biz_home() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null then return '{}'::jsonb; end if;
  return jsonb_build_object(
    'eligible', public.ha_biz_eligible(me),
    'owned', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'kind', b.kind, 'name', b.name, 'code', b.code,
        'customers', (select count(*) from public.ha_biz_customers c where c.biz_id = b.id and c.status = 'active'),
        'pending_staff', (select count(*) from public.ha_biz_staff s where s.biz_id = b.id and s.status = 'pending'))) from public.ha_biz b where b.owner_id = me), '[]'::jsonb),
    'staff_of', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'kind', b.kind, 'name', b.name, 'perms', s.perms, 'title', s.title))
        from public.ha_biz_staff s join public.ha_biz b on b.id = s.biz_id where s.user_id = me and s.status = 'active'), '[]'::jsonb),
    'accounts', (select count(*) from public.ha_biz_customers c where c.user_id = me and c.status = 'active'),
    'due', coalesce((select sum(l.amount) from public.ha_ledger l join public.ha_biz_customers c on c.biz_id = l.biz_id and c.user_id = l.customer_id where l.customer_id = me and c.status = 'active'), 0));
end $$;
grant execute on function public.ha_biz_home() to authenticated;

-- صفحة الدعوة (بدون تسجيل دخول)
create or replace function public.ha_biz_public(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare b public.ha_biz; staff boolean; p record;
begin
  select * into b from public.ha_biz where code = upper(btrim(p_code)) or staff_code = upper(btrim(p_code));
  if not found then return null; end if;
  staff := b.staff_code = upper(btrim(p_code));
  select full_name, avatar_url, governorate into p from public.profiles where id = b.owner_id;
  return jsonb_build_object('name', b.name, 'kind', b.kind, 'label', public.ha_biz_label(b.kind), 'staff', staff,
    'owner', p.full_name, 'avatar', p.avatar_url, 'governorate', p.governorate,
    'customers', (select count(*) from public.ha_biz_customers c where c.biz_id = b.id and c.status = 'active'));
end $$;
grant execute on function public.ha_biz_public(text) to anon, authenticated;

create or replace function public.ha_biz_join(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); b public.ha_biz; nm text; c text := upper(btrim(coalesce(p_code, '')));
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'login'); end if;
  select * into b from public.ha_biz where code = c or staff_code = c;
  if not found then return jsonb_build_object('ok', false, 'why', 'code'); end if;
  if b.owner_id = me then return jsonb_build_object('ok', false, 'why', 'self'); end if;
  select coalesce(full_name, username, 'مستخدم') into nm from public.profiles where id = me;
  if b.staff_code = c then
    if exists (select 1 from public.ha_biz_staff where biz_id = b.id and user_id = me and status in ('pending', 'active')) then
      return jsonb_build_object('ok', true, 'staff', true, 'already', true, 'name', b.name, 'biz', b.id);
    end if;
    insert into public.ha_biz_staff(biz_id, user_id) values (b.id, me) on conflict (biz_id, user_id) do update set status = 'pending', joined_at = now();
    perform public.ha_biz_notify(b.owner_id, 'طلب موظف جديد 👷', nm || ' يريد ينضم كموظف عندك. وافق عليه من موظفيني', 'my-staff.html?b=' || b.id);
    return jsonb_build_object('ok', true, 'staff', true, 'name', b.name, 'biz', b.id);
  end if;
  if exists (select 1 from public.ha_biz_customers where biz_id = b.id and user_id = me and status = 'active') then
    return jsonb_build_object('ok', true, 'already', true, 'name', b.name, 'biz', b.id);
  end if;
  insert into public.ha_biz_customers(biz_id, user_id, via) values (b.id, me, 'link') on conflict (biz_id, user_id) do update set status = 'active', joined_at = now();
  perform public.ha_biz_notify(b.owner_id, 'زبون جديد 🎉', nm || ' انضم لزبائنك', 'my-clients.html?b=' || b.id);
  return jsonb_build_object('ok', true, 'name', b.name, 'biz', b.id);
end $$;
grant execute on function public.ha_biz_join(text) to authenticated;

-- إضافة زبون عنده حساب برقم هاتفه
create or replace function public.ha_biz_add_customer(p_biz uuid, p_phone text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare d text; uid uuid; b public.ha_biz;
begin
  if not public.ha_biz_can(p_biz, 'customers') then raise exception 'Not allowed'; end if;
  select * into b from public.ha_biz where id = p_biz;
  d := regexp_replace(translate(coalesce(p_phone, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '\D', '', 'g');
  if d ~ '^07\d{9}$' then d := '964' || substring(d from 2); elsif d ~ '^09\d{9}$' then d := '98' || substring(d from 2); end if;
  select id into uid from public.profiles where phone = d limit 1;
  if uid is null then return jsonb_build_object('ok', false, 'why', 'notfound'); end if;
  if uid = b.owner_id then return jsonb_build_object('ok', false, 'why', 'self'); end if;
  insert into public.ha_biz_customers(biz_id, user_id, via) values (p_biz, uid, 'manual') on conflict (biz_id, user_id) do update set status = 'active';
  perform public.ha_biz_notify(uid, 'انضفت لزبائن ' || b.name, 'تكدر تشوف حسابك وأخبارهم من «حساباتي»', 'my-accounts.html');
  return jsonb_build_object('ok', true, 'user', uid);
end $$;
grant execute on function public.ha_biz_add_customer(uuid, text) to authenticated;

-- قائمة الزبائن ويا الأرصدة
create or replace function public.ha_biz_customers(p_biz uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare b public.ha_biz;
begin
  if not public.ha_biz_can(p_biz, 'customers') then raise exception 'Not allowed'; end if;
  select * into b from public.ha_biz where id = p_biz;
  return jsonb_build_object(
    'biz', jsonb_build_object('id', b.id, 'kind', b.kind, 'name', b.name, 'code', b.code, 'staff_code', case when b.owner_id = auth.uid() then b.staff_code end,
      'owner', b.owner_id = auth.uid(), 'label', public.ha_biz_label(b.kind),
      'can_ledger', public.ha_biz_can(p_biz, 'ledger'), 'can_chat', public.ha_biz_can(p_biz, 'chat'), 'can_posts', public.ha_biz_can(p_biz, 'posts')),
    'list', coalesce((select jsonb_agg(x order by x.balance desc, x.joined_at desc) from (
      select c.user_id as id, coalesce(p.full_name, p.username, '') as name, case when coalesce(p.hide_phone, false) then null else p.phone end as phone, p.avatar_url, c.joined_at,
             coalesce((select sum(l.amount) from public.ha_ledger l where l.biz_id = p_biz and l.customer_id = c.user_id), 0) as balance,
             (select max(l.created_at) from public.ha_ledger l where l.biz_id = p_biz and l.customer_id = c.user_id) as last_at
        from public.ha_biz_customers c left join public.profiles p on p.id = c.user_id
       where c.biz_id = p_biz and c.status = 'active') x), '[]'::jsonb));
end $$;
grant execute on function public.ha_biz_customers(uuid) to authenticated;

-- دفتر حساب زبون (للشغيل أو للزبون نفسه)
create or replace function public.ha_ledger_list(p_biz uuid, p_customer uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare cu uuid := coalesce(p_customer, auth.uid());
begin
  if not (cu = auth.uid() and exists (select 1 from public.ha_biz_customers where biz_id = p_biz and user_id = cu))
     and not public.ha_biz_can(p_biz, 'customers') then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'balance', coalesce((select sum(amount) from public.ha_ledger where biz_id = p_biz and customer_id = cu), 0),
    'items', coalesce((select jsonb_agg(x order by x.id desc) from (
      select l.id, l.amount, l.kind, l.note, l.created_at, coalesce(p.full_name, p.username, '') as by_name
        from public.ha_ledger l left join public.profiles p on p.id = l.created_by
       where l.biz_id = p_biz and l.customer_id = cu order by l.id desc limit 100) x), '[]'::jsonb));
end $$;
grant execute on function public.ha_ledger_list(uuid, uuid) to authenticated;

create or replace function public.ha_ledger_add(p_biz uuid, p_customer uuid, p_amount bigint, p_kind text, p_note text default null) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.ha_biz; bal bigint; amt bigint;
begin
  if not public.ha_biz_can(p_biz, 'ledger') then raise exception 'Not allowed'; end if;
  if p_kind not in ('debt', 'payment') then raise exception 'نوع غلط'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000 then raise exception 'المبلغ غلط'; end if;
  if not exists (select 1 from public.ha_biz_customers where biz_id = p_biz and user_id = p_customer) then raise exception 'هذا مو من زبائنك'; end if;
  select * into b from public.ha_biz where id = p_biz;
  amt := case when p_kind = 'debt' then p_amount else -p_amount end;
  insert into public.ha_ledger(biz_id, customer_id, amount, kind, note, created_by) values (p_biz, p_customer, amt, p_kind, left(nullif(btrim(coalesce(p_note, '')), ''), 200), auth.uid());
  select coalesce(sum(amount), 0) into bal from public.ha_ledger where biz_id = p_biz and customer_id = p_customer;
  perform public.ha_biz_notify(p_customer,
    case when p_kind = 'debt' then 'انضاف دين بحسابك 📒' else 'انسجلت دفعة ✅' end,
    b.name || ': ' || case when p_kind = 'debt' then 'انضاف ' else 'دفعت ' end || to_char(p_amount, 'FM999,999,999') || ' د.ع' || coalesce(' (' || left(p_note, 60) || ')', '') || '. حسابك هسه ' || to_char(bal, 'FM999,999,999') || ' د.ع',
    'my-accounts.html?b=' || p_biz);
  return bal;
end $$;
grant execute on function public.ha_ledger_add(uuid, uuid, bigint, text, text) to authenticated;

create or replace function public.ha_ledger_remind(p_biz uuid, p_customer uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.ha_biz; bal bigint;
begin
  if not public.ha_biz_can(p_biz, 'ledger') then raise exception 'Not allowed'; end if;
  if exists (select 1 from public.ha_biz_reminders where biz_id = p_biz and customer_id = p_customer and at > now() - interval '20 hours') then raise exception 'ذكّرته اليوم، جرّب باچر'; end if;
  select * into b from public.ha_biz where id = p_biz;
  select coalesce(sum(amount), 0) into bal from public.ha_ledger where biz_id = p_biz and customer_id = p_customer;
  if bal <= 0 then raise exception 'ما عليه دين'; end if;
  insert into public.ha_biz_reminders(biz_id, customer_id, at) values (p_biz, p_customer, now()) on conflict (biz_id, customer_id) do update set at = now();
  perform public.ha_biz_notify(p_customer, 'تذكير بالحساب 🔔', 'عليك ' || to_char(bal, 'FM999,999,999') || ' د.ع عند ' || b.name || '. تكدر تسدّد من المحفظة', 'my-accounts.html?b=' || p_biz);
  return true;
end $$;
grant execute on function public.ha_ledger_remind(uuid, uuid) to authenticated;

-- الزبون يسدّد دينه من المحفظة
create or replace function public.ha_ledger_pay_wallet(p_biz uuid, p_amount bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); b public.ha_biz; r jsonb; bal bigint;
begin
  if not exists (select 1 from public.ha_biz_customers where biz_id = p_biz and user_id = me) then raise exception 'Not allowed'; end if;
  select * into b from public.ha_biz where id = p_biz;
  select coalesce(sum(amount), 0) into bal from public.ha_ledger where biz_id = p_biz and customer_id = me;
  if p_amount is null or p_amount < 250 then raise exception 'أقل مبلغ 250 د.ع'; end if;
  if p_amount > bal then raise exception 'المبلغ أكثر من دينك'; end if;
  r := public.ha_wallet_pay(b.owner_id, p_amount, case when b.kind = 'shop' then 'shop' else 'service' end, 'ledger:' || p_biz || ':' || extract(epoch from clock_timestamp())::bigint, 'تسديد حساب ' || b.name);
  insert into public.ha_ledger(biz_id, customer_id, amount, kind, note, created_by) values (p_biz, me, -p_amount, 'wallet', 'سدّد من المحفظة', me);
  return r || jsonb_build_object('due', bal - p_amount);
end $$;
grant execute on function public.ha_ledger_pay_wallet(uuid, bigint) to authenticated;

-- حساباتي (للزبون)
create or replace function public.ha_my_accounts() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x order by x.balance desc, x.joined_at desc), '[]'::jsonb) from (
    select b.id, b.kind, b.name, public.ha_biz_label(b.kind) as label, b.owner_id, c.joined_at, p.avatar_url, case when coalesce(p.hide_phone, false) then null else p.phone end as owner_phone,
           coalesce((select sum(l.amount) from public.ha_ledger l where l.biz_id = b.id and l.customer_id = auth.uid()), 0) as balance,
           (select jsonb_build_object('body', bp.body, 'at', bp.created_at) from public.ha_biz_posts bp where bp.biz_id = b.id order by bp.id desc limit 1) as last_post
      from public.ha_biz_customers c join public.ha_biz b on b.id = c.biz_id left join public.profiles p on p.id = b.owner_id
     where c.user_id = auth.uid() and c.status = 'active') x;
$$;
grant execute on function public.ha_my_accounts() to authenticated;

create or replace function public.ha_biz_leave(p_biz uuid) returns boolean
language sql security definer set search_path = public, pg_temp as $$
  update public.ha_biz_customers set status = 'left' where biz_id = p_biz and user_id = auth.uid() returning true;
$$;
grant execute on function public.ha_biz_leave(uuid) to authenticated;

-- أخبار الشغيل لزبائنه
create or replace function public.ha_biz_post(p_biz uuid, p_body text) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.ha_biz; n int;
begin
  if not public.ha_biz_can(p_biz, 'posts') then raise exception 'Not allowed'; end if;
  if (select count(*) from public.ha_biz_posts where biz_id = p_biz and created_at > now() - interval '1 day') >= 10 then raise exception 'وصلت حد الأخبار اليومي (10)'; end if;
  select * into b from public.ha_biz where id = p_biz;
  insert into public.ha_biz_posts(biz_id, body, created_by) values (p_biz, btrim(p_body), auth.uid());
  insert into public.notifications(user_id, title, message, link, kind)
    select c.user_id, '📢 ' || b.name, left(btrim(p_body), 300), 'my-accounts.html?b=' || p_biz, 'biz'
      from public.ha_biz_customers c where c.biz_id = p_biz and c.status = 'active';
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.ha_biz_post(uuid, text) to authenticated;

create or replace function public.ha_biz_posts(p_biz uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.ha_biz_customers where biz_id = p_biz and user_id = auth.uid() and status = 'active')
     and not public.ha_biz_can(p_biz, 'customers') then raise exception 'Not allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'body', body, 'at', created_at) order by id desc) from (select * from public.ha_biz_posts where biz_id = p_biz order by id desc limit 20) x), '[]'::jsonb);
end $$;
grant execute on function public.ha_biz_posts(uuid) to authenticated;

-- الموظفين (لصاحب الشغل)
create or replace function public.ha_biz_staff_list(p_biz uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare b public.ha_biz;
begin
  select * into b from public.ha_biz where id = p_biz and owner_id = auth.uid();
  if not found then raise exception 'Not allowed'; end if;
  return jsonb_build_object('biz', jsonb_build_object('id', b.id, 'name', b.name, 'kind', b.kind, 'staff_code', b.staff_code, 'label', public.ha_biz_label(b.kind)),
    'list', coalesce((select jsonb_agg(jsonb_build_object('id', s.user_id, 'name', coalesce(p.full_name, p.username, ''), 'phone', p.phone, 'avatar_url', p.avatar_url,
        'status', s.status, 'title', s.title, 'perms', s.perms, 'joined_at', s.joined_at) order by (s.status = 'pending') desc, s.joined_at desc)
      from public.ha_biz_staff s left join public.profiles p on p.id = s.user_id where s.biz_id = p_biz and s.status <> 'stopped'), '[]'::jsonb));
end $$;
grant execute on function public.ha_biz_staff_list(uuid) to authenticated;

create or replace function public.ha_biz_staff_set(p_biz uuid, p_user uuid, p_status text, p_perms jsonb default null, p_title text default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.ha_biz; pr jsonb;
begin
  select * into b from public.ha_biz where id = p_biz and owner_id = auth.uid();
  if not found then raise exception 'Not allowed'; end if;
  if p_status not in ('active', 'stopped') then raise exception 'حالة غلط'; end if;
  if p_perms is not null then
    pr := jsonb_build_object('customers', coalesce((p_perms->>'customers')::boolean, false), 'ledger', coalesce((p_perms->>'ledger')::boolean, false),
                             'chat', coalesce((p_perms->>'chat')::boolean, false), 'posts', coalesce((p_perms->>'posts')::boolean, false));
  end if;
  update public.ha_biz_staff set status = p_status, perms = coalesce(pr, perms), title = coalesce(left(nullif(btrim(p_title), ''), 40), title)
   where biz_id = p_biz and user_id = p_user;
  if not found then raise exception 'الموظف مو موجود'; end if;
  perform public.ha_biz_notify(p_user, case when p_status = 'active' then 'صرت موظف عند ' || b.name || ' ✅' else 'انتهى شغلك عند ' || b.name end,
    case when p_status = 'active' then 'تلگى شغلك بالرئيسية' else 'حسابك الشخصي يبقى مثل ما هو' end, 'index.html');
  return true;
end $$;
grant execute on function public.ha_biz_staff_set(uuid, uuid, text, jsonb, text) to authenticated;

create or replace function public.ha_biz_regen(p_biz uuid, p_which text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare c text;
begin
  if not exists (select 1 from public.ha_biz where id = p_biz and owner_id = auth.uid()) then raise exception 'Not allowed'; end if;
  if p_which = 'staff' then c := public.ha_biz_newcode('S'); update public.ha_biz set staff_code = c where id = p_biz;
  else c := public.ha_biz_newcode(); update public.ha_biz set code = c where id = p_biz; end if;
  return c;
end $$;
grant execute on function public.ha_biz_regen(uuid, text) to authenticated;

create or replace function public.ha_biz_rename(p_biz uuid, p_name text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if char_length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'الاسم قصير'; end if;
  update public.ha_biz set name = left(btrim(p_name), 80) where id = p_biz and owner_id = auth.uid();
  return found;
end $$;
grant execute on function public.ha_biz_rename(uuid, text) to authenticated;

commit;
notify pgrst, 'reload schema';
