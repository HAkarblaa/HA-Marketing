-- أسعار التكسي والتوصيل (2027-01-01): كانت مكتوبة بالكود، هسة الأدمن الرئيسي يعدّلها من admin-fares.html.
-- الأجرة = فتح العداد + كيلو × سعر الكيلو + دقيقة × سعر الدقيقة، تتقرّب لأقرب 250، وما تنزل عن أقل أجرة.
begin;
set local lock_timeout = '15s';

create table if not exists public.ha_transport_fares (
  kind text not null check (kind in ('taxi', 'delivery')),
  code text not null,                 -- نفس data-name بالصفحة
  icon text not null default '🚕',
  label text not null,
  note text,
  base int not null default 0 check (base between 0 and 1000000),
  per_km int not null default 0 check (per_km between 0 and 1000000),
  per_min int not null default 0 check (per_min between 0 and 1000000),
  min_fare int not null default 0 check (min_fare between 0 and 10000000),
  active boolean not null default true,
  sort int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (kind, code)
);
insert into public.ha_transport_fares(kind, code, icon, label, note, base, per_km, per_min, sort) values
  ('taxi', 'اقتصادي', '🚕', 'اقتصادي', 'أوفر', 1000, 500, 20, 1),
  ('taxi', 'عادي', '🚖', 'عادي', 'مريح', 1500, 650, 25, 2),
  ('taxi', 'VIP', '🚘', 'VIP', 'مميز', 2500, 900, 35, 3),
  ('delivery', 'دراجة', '🛵', 'دراجة', null, 750, 350, 12, 1),
  ('delivery', 'تكتك توصيل', '🛺', 'تكتك توصيل', null, 1000, 450, 15, 2),
  ('delivery', 'سيارة توصيل', '🚗', 'سيارة توصيل', null, 1750, 650, 20, 3)
on conflict do nothing;
alter table public.ha_transport_fares enable row level security;
drop policy if exists tf_read on public.ha_transport_fares;
create policy tf_read on public.ha_transport_fares for select to anon, authenticated using (true);
grant select on public.ha_transport_fares to anon, authenticated;

do $$ begin
  if to_regproc('public.ha_audit_trg') is not null then
    execute 'drop trigger if exists ha_audit on public.ha_transport_fares';
    execute 'create trigger ha_audit after update on public.ha_transport_fares for each row execute function public.ha_audit_trg(''all'')';
  end if;
end $$;

create or replace function public.ha_admin_fare_save(p_kind text, p_code text, p_base int, p_km int, p_min int, p_min_fare int, p_active boolean, p_label text default null, p_note text default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  update public.ha_transport_fares set
    base = greatest(0, least(1000000, coalesce(p_base, base))), per_km = greatest(0, least(1000000, coalesce(p_km, per_km))),
    per_min = greatest(0, least(1000000, coalesce(p_min, per_min))), min_fare = greatest(0, least(10000000, coalesce(p_min_fare, min_fare))),
    active = coalesce(p_active, active), label = coalesce(nullif(btrim(left(coalesce(p_label, ''), 40)), ''), label),
    note = case when p_note is null then note else nullif(btrim(left(p_note, 60)), '') end, updated_at = now()
  where kind = p_kind and code = p_code;
  return found;
end $$;
grant execute on function public.ha_admin_fare_save(text, text, int, int, int, int, boolean, text, text) to authenticated;

commit;
notify pgrst, 'reload schema';
