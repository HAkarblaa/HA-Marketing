-- ادعُ صديق واربح فلوس (2027-01-01)
-- كل صديق جديد يفعّل حسابه بالكود = 50 نقطة دعوات للداعي (منفصلة عن نقاط الألعاب).
-- كل 1000 نقطة = 500 دينار. أقل سحب 2000 نقطة. ماكو حد لعدد الدعوات.
-- السحب يدوي: المستخدم يطلب (سوبر كي، ماستر كارد، زين كاش، رصيد زين، رصيد آسيا)،
-- الأدمن الرئيسي يدفع ويدوس «دفعت». الغش ينراجع بدون حذف حساب.
begin;
set local lock_timeout = '15s';

create table if not exists public.ha_ref_settings (
  id int primary key default 1 check (id = 1),
  per_invite int not null default 50 check (per_invite between 0 and 100000),
  iqd_per_1000 int not null default 500 check (iqd_per_1000 between 0 and 1000000),
  min_points int not null default 2000 check (min_points between 0 and 10000000),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.ha_ref_settings(id) values (1) on conflict do nothing;
alter table public.ha_ref_settings enable row level security;

-- الدعوات القديمة (قبل هذا النظام) تبقى نقاط ألعاب وما تنحسب فلوس
alter table public.ha_referrals add column if not exists status text;
alter table public.ha_referrals add column if not exists cash_points int not null default 0;
alter table public.ha_referrals add column if not exists credited_at timestamptz;
alter table public.ha_referrals add column if not exists reviewed_by uuid;
update public.ha_referrals set status = 'legacy' where status is null;
alter table public.ha_referrals alter column status set default 'pending';
alter table public.ha_referrals alter column status set not null;
do $$ begin
  alter table public.ha_referrals add constraint ha_referrals_status_chk check (status in ('pending', 'credited', 'rejected', 'legacy'));
exception when duplicate_object then null; end $$;

create table if not exists public.ha_ref_payouts (
  id bigserial primary key,
  user_id uuid not null,
  points int not null check (points > 0),
  amount int not null check (amount >= 0),
  method text not null check (method in ('superkey', 'mastercard', 'zaincash', 'zain', 'asia')),
  account text not null check (char_length(account) between 4 and 60),
  status text not null default 'pending' check (status in ('pending', 'paid', 'rejected')),
  note text,
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by uuid
);
create index if not exists ha_ref_payouts_user on public.ha_ref_payouts(user_id, created_at desc);
create index if not exists ha_ref_payouts_status on public.ha_ref_payouts(status, created_at);
alter table public.ha_ref_payouts enable row level security;
drop policy if exists ha_ref_payouts_own on public.ha_ref_payouts;
create policy ha_ref_payouts_own on public.ha_ref_payouts for select to authenticated using (user_id = auth.uid());
grant select on public.ha_ref_payouts to authenticated;

do $$ begin
  if to_regproc('public.ha_audit_trg') is not null then
    execute 'drop trigger if exists ha_audit on public.ha_ref_payouts';
    execute 'create trigger ha_audit after update on public.ha_ref_payouts for each row execute function public.ha_audit_trg(''all'')';
    execute 'drop trigger if exists ha_audit on public.ha_ref_settings';
    execute 'create trigger ha_audit after update on public.ha_ref_settings for each row execute function public.ha_audit_trg(''all'')';
  end if;
end $$;

-- رصيد نقاط الدعوات = المحسوبة - (المسحوبة + اللي تنتظر)
create or replace function public.ha_ref_balance(p_user uuid) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select (coalesce((select sum(cash_points) from public.ha_referrals where inviter = p_user and status = 'credited'), 0)
        - coalesce((select sum(points) from public.ha_ref_payouts where user_id = p_user and status in ('pending', 'paid')), 0))::int
$$;
revoke all on function public.ha_ref_balance(uuid) from public, anon, authenticated;

-- تنحسب الدعوة من يتفعّل حساب الصديق بالكود
create or replace function public.ha_ref_credit(p_invitee uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.ha_referrals; s public.ha_ref_settings; nm text;
begin
  select * into r from public.ha_referrals where invitee = p_invitee for update;
  if not found or r.status <> 'pending' then return false; end if;
  if not exists (select 1 from public.ha_signup_codes where user_id = p_invitee and status = 'verified') then return false; end if;
  select * into s from public.ha_ref_settings where id = 1;
  update public.ha_referrals set status = 'credited', cash_points = s.per_invite, credited_at = now() where invitee = p_invitee;
  nm := coalesce((select coalesce(full_name, username) from public.profiles where id = p_invitee), 'صديقك');
  perform public.ha_try_notify(r.inviter, '🎉 +' || s.per_invite || ' نقطة دعوات', nm || ' فعّل حسابه بدعوتك.', 'general');
  return true;
end $$;
revoke all on function public.ha_ref_credit(uuid) from public, anon, authenticated;

create or replace function public.ha_ref_on_verify() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status = 'verified' and old.status is distinct from 'verified' then
    begin perform public.ha_ref_credit(new.user_id); exception when others then null; end;
  end if;
  return new;
end $$;
drop trigger if exists ha_ref_on_verify on public.ha_signup_codes;
create trigger ha_ref_on_verify after update of status on public.ha_signup_codes for each row execute function public.ha_ref_on_verify();

-- الحساب الجديد يثبّت منو دعاه (بدون حد يومي؛ الصديق ياخذ 50 نقطة ألعاب هدية)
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
  insert into public.ha_referrals(invitee, inviter, code, inviter_points, invitee_points, status) values (me, inv, t, 0, 50, 'pending');
  update public.profiles set points = coalesce(points, 0) + 50 where id = me;
  if not public.ha_ref_credit(me) then
    nm := coalesce(public.ha_chat_profile(me)->>'name', 'صديقك');
    perform public.ha_try_notify(inv, '👋 صديقك سجّل', nm || ' سجّل بدعوتك. توصلك النقاط من يفعّل حسابه.', 'general');
  end if;
  return jsonb_build_object('ok', true, 'points', 50);
end $$;
grant execute on function public.ha_ref_claim(text) to authenticated;

-- صفحتي: الكود، الرصيد، الأصدقاء، طلبات السحب
create or replace function public.ha_my_ref() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c text; a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; b bytea; i int; s public.ha_ref_settings; bal int;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  select code into c from public.ha_ref_codes where user_id = me;
  while c is null loop
    b := uuid_send(gen_random_uuid()); c := '';
    for i in 0..5 loop c := c || substr(a, (get_byte(b, i) % 31) + 1, 1); end loop;
    begin insert into public.ha_ref_codes(user_id, code) values (me, c);
    exception when unique_violation then select code into c from public.ha_ref_codes where user_id = me; end;
  end loop;
  select * into s from public.ha_ref_settings where id = 1;
  bal := public.ha_ref_balance(me);
  return jsonb_build_object('code', c,
    'count', (select count(*) from public.ha_referrals where inviter = me and status = 'credited'),
    'waiting', (select count(*) from public.ha_referrals where inviter = me and status = 'pending'),
    'all', (select count(*) from public.ha_referrals where inviter = me),
    'points', bal,
    'earned', coalesce((select sum(cash_points) from public.ha_referrals where inviter = me and status = 'credited'), 0),
    'per_invite', s.per_invite, 'rate', s.iqd_per_1000, 'min', s.min_points, 'enabled', s.enabled,
    'pending_payout', exists (select 1 from public.ha_ref_payouts where user_id = me and status = 'pending'),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(p.full_name, p.username, 'صديق'), 'at', r.created_at, 'status', r.status, 'pts', r.cash_points) order by r.created_at desc)
       from (select * from public.ha_referrals where inviter = me order by created_at desc limit 50) r left join public.profiles p on p.id = r.invitee), '[]'::jsonb),
    'payouts', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'points', points, 'amount', amount, 'method', method, 'status', status, 'at', created_at, 'note', note) order by created_at desc)
       from (select * from public.ha_ref_payouts where user_id = me order by created_at desc limit 10) x), '[]'::jsonb));
end $$;
grant execute on function public.ha_my_ref() to authenticated;

create or replace function public.ha_ref_payout_request(p_points int, p_method text, p_account text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); s public.ha_ref_settings; bal int; amt int; acc text := btrim(coalesce(p_account, '')); nm text;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  select * into s from public.ha_ref_settings where id = 1;
  if not s.enabled then raise exception 'السحب متوقف هسة'; end if;
  if p_method not in ('superkey', 'mastercard', 'zaincash', 'zain', 'asia') then raise exception 'اختار طريقة الاستلام'; end if;
  if char_length(acc) < 4 or char_length(acc) > 60 then raise exception 'اكتب الرقم صح'; end if;
  perform pg_advisory_xact_lock(hashtext('ha_ref_payout:' || me::text));
  if exists (select 1 from public.ha_ref_payouts where user_id = me and status = 'pending') then raise exception 'عندك طلب سحب ينتظر'; end if;
  bal := public.ha_ref_balance(me);
  if p_points is null or p_points < s.min_points then raise exception 'أقل سحب % نقطة', s.min_points; end if;
  if p_points > bal then raise exception 'رصيدك % نقطة بس', bal; end if;
  amt := (p_points::bigint * s.iqd_per_1000 / 1000)::int;
  insert into public.ha_ref_payouts(user_id, points, amount, method, account) values (me, p_points, amt, p_method, acc);
  select coalesce(full_name, username, phone, 'مستخدم') into nm from public.profiles where id = me;
  begin
    insert into public.notifications(user_id, title, message, link, kind)
    select a.user_id, '💸 طلب سحب دعوات', nm || ' طلب ' || amt || ' د.ع', 'admin-ref-payouts.html', 'general'
      from public.app_admins a where a.is_active and a.is_super_admin;
  exception when others then null; end;
  return jsonb_build_object('ok', true, 'amount', amt);
end $$;
grant execute on function public.ha_ref_payout_request(int, text, text) to authenticated;

-- كم صديق من أصدقائه يشارك جهاز وياه أو ويا صديق ثاني
create or replace function public.ha_ref_shared(p_user uuid) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select count(distinct r.invitee)::int
    from public.ha_referrals r
    join public.ha_trusted_devices d on d.user_id = r.invitee
   where r.inviter = p_user and r.status <> 'legacy'
     and exists (select 1 from public.ha_trusted_devices d2
                  where d2.device_id = d.device_id and d2.user_id <> r.invitee
                    and (d2.user_id = p_user or d2.user_id in (select invitee from public.ha_referrals where inviter = p_user)))
$$;
revoke all on function public.ha_ref_shared(uuid) from public, anon, authenticated;

create or replace function public.ha_admin_ref_payouts(p_status text default 'pending') returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'settings', (select to_jsonb(s) from public.ha_ref_settings s where id = 1),
    'counts', (select jsonb_build_object('pending', count(*) filter (where status = 'pending'), 'paid', count(*) filter (where status = 'paid'), 'rejected', count(*) filter (where status = 'rejected'),
                 'paid_sum', coalesce(sum(amount) filter (where status = 'paid'), 0)) from public.ha_ref_payouts),
    'rows', coalesce((select jsonb_agg(x order by x.created_at) from (
      select o.id, o.user_id, o.points, o.amount, o.method, o.account, o.status, o.note, o.created_at, o.handled_at,
             coalesce(p.full_name, p.username, 'مستخدم') as name, p.phone,
             (select count(*) from public.ha_referrals where inviter = o.user_id and status = 'credited') as invites,
             (select count(*) from public.ha_referrals where inviter = o.user_id and status = 'rejected') as rejected,
             public.ha_ref_shared(o.user_id) as shared,
             public.ha_ref_balance(o.user_id) as balance
        from public.ha_ref_payouts o left join public.profiles p on p.id = o.user_id
       where o.status = coalesce(p_status, 'pending')
       order by o.created_at desc limit 100) x), '[]'::jsonb));
end $$;
grant execute on function public.ha_admin_ref_payouts(text) to authenticated;

create or replace function public.ha_admin_ref_invitees(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
    select r.invitee, r.status, r.cash_points, r.created_at, coalesce(p.full_name, p.username, 'مستخدم') as name, p.phone,
           exists (select 1 from public.ha_trusted_devices d join public.ha_trusted_devices d2 on d2.device_id = d.device_id and d2.user_id <> d.user_id
                    where d.user_id = r.invitee and (d2.user_id = p_user or d2.user_id in (select invitee from public.ha_referrals where inviter = p_user))) as shared
      from public.ha_referrals r left join public.profiles p on p.id = r.invitee
     where r.inviter = p_user and r.status <> 'legacy'
     order by r.created_at desc limit 300) x), '[]'::jsonb);
end $$;
grant execute on function public.ha_admin_ref_invitees(uuid) to authenticated;

-- المراجعة: ترفض دعوة (ما تنحسب) أو ترجعها. الحساب ما ينمس.
create or replace function public.ha_admin_ref_review(p_invitee uuid, p_reject boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.ha_referrals; s public.ha_ref_settings;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  select * into r from public.ha_referrals where invitee = p_invitee for update;
  if not found or r.status = 'legacy' then return false; end if;
  if p_reject then
    update public.ha_referrals set status = 'rejected', cash_points = 0, reviewed_by = auth.uid() where invitee = p_invitee;
  elsif r.status = 'rejected' then
    select * into s from public.ha_ref_settings where id = 1;
    if exists (select 1 from public.ha_signup_codes where user_id = p_invitee and status = 'verified') then
      update public.ha_referrals set status = 'credited', cash_points = s.per_invite, credited_at = coalesce(credited_at, now()), reviewed_by = auth.uid() where invitee = p_invitee;
    else
      update public.ha_referrals set status = 'pending', reviewed_by = auth.uid() where invitee = p_invitee;
    end if;
  end if;
  return true;
end $$;
grant execute on function public.ha_admin_ref_review(uuid, boolean) to authenticated;

create or replace function public.ha_admin_ref_payout_set(p_id bigint, p_action text, p_note text default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.ha_ref_payouts; lbl text;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  select * into o from public.ha_ref_payouts where id = p_id for update;
  if not found or o.status <> 'pending' then raise exception 'الطلب مو منتظر'; end if;
  lbl := case o.method when 'superkey' then 'سوبر كي' when 'mastercard' then 'ماستر كارد' when 'zaincash' then 'زين كاش' when 'zain' then 'رصيد زين' else 'رصيد آسيا' end;
  if p_action = 'paid' then
    update public.ha_ref_payouts set status = 'paid', note = nullif(btrim(coalesce(p_note, '')), ''), handled_at = now(), handled_by = auth.uid() where id = p_id;
    perform public.ha_try_notify(o.user_id, '✅ وصلتك فلوس الدعوات', 'انرسل ' || o.amount || ' د.ع على ' || lbl || '. شكراً لأنك تدعو أصدقاءك 💚', 'general');
    begin
      execute 'insert into public.ha_fin_entries(kind, category, title, amount, created_by) values (''expense'', ''prizes'', $1, $2, $3)'
        using 'جوائز الدعوات: ' || coalesce((select coalesce(full_name, username) from public.profiles where id = o.user_id), 'مستخدم'), o.amount::bigint, auth.uid();
    exception when others then null; end;
  elsif p_action = 'reject' then
    update public.ha_ref_payouts set status = 'rejected', note = nullif(btrim(coalesce(p_note, '')), ''), handled_at = now(), handled_by = auth.uid() where id = p_id;
    perform public.ha_try_notify(o.user_id, 'طلب السحب ما انقبل', coalesce(nullif(btrim(coalesce(p_note, '')), ''), 'راجع صفحة الدعوة أو راسلنا بالدعم.') || ' النقاط رجعت لرصيدك.', 'general');
  else
    raise exception 'عملية غلط';
  end if;
  return true;
end $$;
grant execute on function public.ha_admin_ref_payout_set(bigint, text, text) to authenticated;

create or replace function public.ha_admin_ref_settings(p_per_invite int, p_rate int, p_min int, p_enabled boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Not allowed'; end if;
  update public.ha_ref_settings set per_invite = p_per_invite, iqd_per_1000 = p_rate, min_points = p_min, enabled = p_enabled, updated_at = now() where id = 1;
  return true;
end $$;
grant execute on function public.ha_admin_ref_settings(int, int, int, boolean) to authenticated;

-- عدد طلبات السحب بلوحة الإدارة
do $$ declare src text;
begin
  select pg_get_functiondef('public.ha_admin_pending_counts()'::regprocedure) into src;
  if position('ha_ref_payouts' in src) = 0 then
    src := replace(src, '  return out;
end',
      '  begin select count(*) into n from public.ha_ref_payouts where status = ''pending''; out := out || jsonb_build_object(''payouts'', n); exception when others then null; end;
  return out;
end');
    execute src;
  end if;
end $$;

commit;
notify pgrst, 'reload schema';
