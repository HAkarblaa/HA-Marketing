-- حسابات متجري + مولدتي (2027-01-01): نسخ مستقلة داخل HA Marketing من برنامج محاسبة HA (وضع المعالجات) وبرنامج المولدة.
-- البيانات هنا بس (سيرفر HA Marketing)، بجداول جديدة بأسماء خاصة. ماكو أي اتصال أو بيانات مشتركة ويا محاسبة HA.
begin;
set local lock_timeout = '15s';

-- ===== حسابات متجري =====
create table if not exists public.ha_store_workspaces (
  user_id uuid primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.ha_store_workspaces enable row level security;
drop policy if exists hsw_own on public.ha_store_workspaces;
create policy hsw_own on public.ha_store_workspaces for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.ha_store_workspaces to authenticated;

-- منو يگدر يفتح حسابات متجري: الأدمن الرئيسي، أو صاحب متجر مقبول، أو بائع مقبول
create or replace function public.ha_store_eligible() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare ok boolean := false;
begin
  if auth.uid() is null then return false; end if;
  if coalesce(public.is_super_admin(), false) then return true; end if;
  begin
    execute 'select exists (select 1 from public.shop_businesses where owner_user_id = auth.uid() and lower(coalesce(approval_status, '''')) in (''approved'', ''active''))' into ok;
  exception when others then ok := false; end;
  if ok then return true; end if;
  begin
    execute 'select coalesce(public.has_approved_role(''seller''), false)' into ok;
  exception when others then ok := false; end;
  return coalesce(ok, false);
end $$;
grant execute on function public.ha_store_eligible() to authenticated;

-- البرنامج المنسوخ يقرا «اشتراك» و«أدمن»: هنا يطلع اشتراك وضع المعالجات لكل واحد يحق إله، وماكو أدمن
create or replace view public.ha_store_subs as
  select auth.uid() as user_id, true as active, null::timestamptz as expires_at, 'processor'::text as module_type
  where public.ha_store_eligible();
create or replace view public.ha_store_admins as
  select null::uuid as user_id where false;
grant select on public.ha_store_subs, public.ha_store_admins to authenticated;

-- ===== مولدتي =====
create table if not exists public.ha_gen_workspaces (
  id uuid primary key default gen_random_uuid(),
  generator_name text, owner_name text, phone text, address text,
  amp_price numeric default 18000, fuel_liter_price numeric default 0, active boolean default true,
  created_at timestamptz default now(), oil_price numeric default 0, worker_cost numeric default 0, operating_cost numeric default 0
);
create table if not exists public.ha_gen_profiles (
  user_id uuid primary key, workspace_id uuid references public.ha_gen_workspaces(id) on delete cascade,
  username text, display_name text, role text default 'owner', active boolean default true,
  created_at timestamptz default now(), email text, phone text
);
create table if not exists public.ha_gen_subscribers (
  id uuid primary key default gen_random_uuid(), workspace_id uuid references public.ha_gen_workspaces(id) on delete cascade,
  full_name text, amps numeric default 0, jawza_number text, phone text, address text, active boolean default true,
  created_at timestamptz default now(), area text, notes text
);
create table if not exists public.ha_gen_bills (
  id uuid primary key default gen_random_uuid(), workspace_id uuid references public.ha_gen_workspaces(id) on delete cascade,
  subscriber_id uuid, bill_month date, amps numeric, amp_price numeric, total_amount numeric default 0, paid_amount numeric default 0,
  notes text, created_at timestamptz default now()
);
create table if not exists public.ha_gen_payments (
  id uuid primary key default gen_random_uuid(), workspace_id uuid references public.ha_gen_workspaces(id) on delete cascade,
  subscriber_id uuid, bill_id uuid, amount numeric, payment_date timestamptz default now(), notes text,
  created_at timestamptz default now(), bill_month date, method text default 'نقدي'
);
create table if not exists public.ha_gen_expenses (
  id uuid primary key default gen_random_uuid(), workspace_id uuid references public.ha_gen_workspaces(id) on delete cascade,
  expense_date date default current_date, category text, amount numeric default 0, description text, created_at timestamptz default now(),
  title text, qty numeric default 1, unit_price numeric default 0, notes text
);
create table if not exists public.ha_gen_fuel (
  id uuid primary key default gen_random_uuid(), workspace_id uuid references public.ha_gen_workspaces(id) on delete cascade,
  fuel_date date default current_date, liters numeric default 0, price_per_liter numeric default 0, total_cost numeric,
  supplier text, notes text, created_at timestamptz default now()
);
create table if not exists public.ha_gen_maintenance (
  id uuid primary key default gen_random_uuid(), workspace_id uuid references public.ha_gen_workspaces(id) on delete cascade,
  maintenance_date date default current_date, maintenance_type text, description text, cost numeric default 0,
  technician text, next_maintenance_date date, created_at timestamptz default now()
);
-- جداول يقراها البرنامج (طلبات تعديل الحساب والأجهزة)؛ هنا تبقى فارغة لأن الحساب والجهاز من حساب التطبيق نفسه
create table if not exists public.ha_gen_account_change_requests (
  id uuid primary key default gen_random_uuid(), user_id uuid, workspace_id uuid, request_type text, requested_data jsonb default '{}'::jsonb,
  status text default 'pending', admin_note text, created_at timestamptz default now(), reviewed_at timestamptz, reviewed_by uuid
);
create table if not exists public.ha_gen_device_requests (
  id uuid primary key default gen_random_uuid(), user_id uuid, workspace_id uuid, device_key text, device_name text, user_agent text,
  status text default 'pending', admin_note text, created_at timestamptz default now(), reviewed_at timestamptz, reviewed_by uuid
);
create table if not exists public.ha_gen_user_devices (
  id uuid primary key default gen_random_uuid(), user_id uuid, device_key text, device_name text, user_agent text, approved boolean default true,
  approved_at timestamptz, approved_by uuid, last_seen_at timestamptz, created_at timestamptz default now()
);
create index if not exists ha_gen_subscribers_ws on public.ha_gen_subscribers(workspace_id);
create index if not exists ha_gen_bills_ws on public.ha_gen_bills(workspace_id);
create index if not exists ha_gen_payments_ws on public.ha_gen_payments(workspace_id);

create or replace function public.ha_gen_my_workspace_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select workspace_id from public.ha_gen_profiles where user_id = auth.uid() and active is not false limit 1
$$;
grant execute on function public.ha_gen_my_workspace_id() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['ha_gen_subscribers','ha_gen_bills','ha_gen_payments','ha_gen_expenses','ha_gen_fuel','ha_gen_maintenance'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_ws on public.%I', t);
    execute format('create policy own_ws on public.%I for all to authenticated using (workspace_id = public.ha_gen_my_workspace_id()) with check (workspace_id = public.ha_gen_my_workspace_id())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  foreach t in array array['ha_gen_account_change_requests','ha_gen_device_requests','ha_gen_user_devices'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_user on public.%I', t);
    execute format('create policy own_user on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
alter table public.ha_gen_workspaces enable row level security;
drop policy if exists own_ws on public.ha_gen_workspaces;
create policy own_ws on public.ha_gen_workspaces for all to authenticated using (id = public.ha_gen_my_workspace_id()) with check (id = public.ha_gen_my_workspace_id());
grant select, update on public.ha_gen_workspaces to authenticated;
alter table public.ha_gen_profiles enable row level security;
drop policy if exists own_row on public.ha_gen_profiles;
create policy own_row on public.ha_gen_profiles for select to authenticated using (user_id = auth.uid());
grant select on public.ha_gen_profiles to authenticated;

-- أول مرة يفتح «مولدتي»: تنسوّي مولدته وحسابه بيها (تبدأ فارغة)
create or replace function public.ha_gen_ensure() returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); w uuid; nm text; ph text; un text;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  select workspace_id into w from public.ha_gen_profiles where user_id = me;
  if w is not null then return w; end if;
  select coalesce(full_name, username, 'صاحب المولدة'), phone, username into nm, ph, un from public.profiles where id = me;
  insert into public.ha_gen_workspaces(generator_name, owner_name, phone) values ('مولدتي', nm, ph) returning id into w;
  insert into public.ha_gen_profiles(user_id, workspace_id, username, display_name, role, phone)
    values (me, w, coalesce(un, 'owner'), nm, 'owner', ph)
    on conflict (user_id) do update set workspace_id = excluded.workspace_id;
  return w;
end $$;
grant execute on function public.ha_gen_ensure() to authenticated;

commit;
notify pgrst, 'reload schema';
