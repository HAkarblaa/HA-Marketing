-- الدفعة 4: "ادعُ صديق". لكل مستخدم كود دعوة، والصديق الجديد يسجّل بالرابط:
-- الداعي ياخذ 100 نقطة والصديق 50 نقطة. مرة وحدة لكل حساب جديد، وخلال 7 أيام من تسجيله.
begin;

create table if not exists public.ha_ref_codes (
  user_id uuid primary key,
  code text not null unique check (code ~ '^[A-Z2-9]{6}$'),
  created_at timestamptz not null default now()
);
create table if not exists public.ha_referrals (
  invitee uuid primary key,
  inviter uuid not null,
  code text not null,
  inviter_points int not null default 100,
  invitee_points int not null default 50,
  created_at timestamptz not null default now()
);
create index if not exists ha_referrals_inviter_idx on public.ha_referrals(inviter, created_at desc);
alter table public.ha_ref_codes enable row level security;
alter table public.ha_referrals enable row level security;
drop policy if exists ha_ref_codes_own on public.ha_ref_codes;
create policy ha_ref_codes_own on public.ha_ref_codes for select to authenticated using (user_id = auth.uid());
drop policy if exists ha_referrals_own on public.ha_referrals;
create policy ha_referrals_own on public.ha_referrals for select to authenticated
  using (inviter = auth.uid() or invitee = auth.uid() or coalesce(public.is_super_admin(), false));
grant select on public.ha_ref_codes, public.ha_referrals to authenticated;

-- كودي (ينصنع أول مرة)
create or replace function public.ha_my_ref() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c text; a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; b bytea; i int;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  select code into c from public.ha_ref_codes where user_id = me;
  while c is null loop
    b := uuid_send(gen_random_uuid()); c := '';
    for i in 0..5 loop c := c || substr(a, (get_byte(b, i) % 31) + 1, 1); end loop;
    begin insert into public.ha_ref_codes(user_id, code) values (me, c);
    exception when unique_violation then
      select code into c from public.ha_ref_codes where user_id = me;  -- انصنع بنفس اللحظة أو تكرر الكود
    end;
  end loop;
  return jsonb_build_object('code', c,
    'count', (select count(*) from public.ha_referrals where inviter = me),
    'points', coalesce((select sum(inviter_points) from public.ha_referrals where inviter = me), 0),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(p.full_name, p.username, 'صديق'), 'at', r.created_at) order by r.created_at desc)
       from (select * from public.ha_referrals where inviter = me order by created_at desc limit 30) r left join public.profiles p on p.id = r.invitee), '[]'::jsonb));
end $$;
grant execute on function public.ha_my_ref() to authenticated;

-- الحساب الجديد يثبّت منو دعاه
create or replace function public.ha_ref_claim(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); inv uuid; t text := upper(btrim(coalesce(p_code,''))); made timestamptz; nm text;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'login'); end if;
  if exists (select 1 from public.ha_referrals where invitee = me) then return jsonb_build_object('ok', false, 'why', 'done'); end if;
  select user_id into inv from public.ha_ref_codes where code = t;
  if inv is null then return jsonb_build_object('ok', false, 'why', 'code'); end if;
  if inv = me then return jsonb_build_object('ok', false, 'why', 'self'); end if;
  select created_at into made from auth.users where id = me and not coalesce(is_anonymous, false);
  if made is null or made < now() - interval '7 days' then return jsonb_build_object('ok', false, 'why', 'old'); end if;
  -- حد 20 دعوة باليوم لكل شخص حتى ما ينلعب بالنقاط
  if (select count(*) from public.ha_referrals where inviter = inv and created_at > now() - interval '1 day') >= 20 then
    return jsonb_build_object('ok', false, 'why', 'limit');
  end if;
  insert into public.ha_referrals(invitee, inviter, code) values (me, inv, t);
  update public.profiles set points = coalesce(points, 0) + 100 where id = inv;
  update public.profiles set points = coalesce(points, 0) + 50 where id = me;
  nm := coalesce(public.ha_chat_profile(me)->>'name', 'صديقك');
  perform public.ha_try_notify(inv, '🎉 صديقك سجّل', nm || ' سجّل بدعوتك وأخذت 100 نقطة.', 'general');
  return jsonb_build_object('ok', true, 'points', 50);
end $$;
grant execute on function public.ha_ref_claim(text) to authenticated;

notify pgrst, 'reload schema';
commit;
