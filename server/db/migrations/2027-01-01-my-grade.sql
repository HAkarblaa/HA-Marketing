-- صف الطالب ينحفظ بالحساب (2027-01-01) حتى يبقى إذا بدّل تلفون
begin;
set local lock_timeout = '15s';
create table if not exists public.ha_my_grade (
  user_id uuid primary key,
  leaf bigint not null,
  updated_at timestamptz not null default now()
);
alter table public.ha_my_grade enable row level security;
drop policy if exists ha_my_grade_own on public.ha_my_grade;
create policy ha_my_grade_own on public.ha_my_grade for select to authenticated using (user_id = auth.uid());
grant select on public.ha_my_grade to authenticated;

create or replace function public.ha_set_my_leaf(p_leaf bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then return false; end if;
  if p_leaf is null then delete from public.ha_my_grade where user_id = auth.uid(); return true; end if;
  if not exists (select 1 from public.ha_edu_nodes where id = p_leaf and active and kind in ('grade', 'branch')) then return false; end if;
  insert into public.ha_my_grade(user_id, leaf) values (auth.uid(), p_leaf)
    on conflict (user_id) do update set leaf = excluded.leaf, updated_at = now();
  return true;
end $$;
grant execute on function public.ha_set_my_leaf(bigint) to authenticated;

create or replace function public.ha_my_leaf() returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select leaf from public.ha_my_grade where user_id = auth.uid()
$$;
grant execute on function public.ha_my_leaf() to authenticated;

commit;
notify pgrst, 'reload schema';
