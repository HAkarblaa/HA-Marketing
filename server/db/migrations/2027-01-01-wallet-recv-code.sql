-- تحويل المحفظة بين شخصين بالمعرّف + كود المستلم (2027-01-01): كل واحد عنده كود 6 أرقام بمحفظته يعطيه للي يحوّله.
-- المرسل يكتب @المعرّف والكود؛ إذا ما يتطابقون ما يمشي التحويل. 5 محاولات غلط بالساعة. التحويل المباشر بدون كود ينرفض.
begin;
set local lock_timeout = '15s';

create table if not exists public.ha_wallet_recv_codes (
  user_id uuid primary key,
  code text not null,
  updated_at timestamptz not null default now()
);
alter table public.ha_wallet_recv_codes enable row level security;

create table if not exists public.ha_wallet_code_tries (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index if not exists ha_wallet_code_tries_u on public.ha_wallet_code_tries(user_id, at desc);
alter table public.ha_wallet_code_tries enable row level security;

create or replace function public.ha_wallet_my_code(p_new boolean default false) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c text;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  select code into c from public.ha_wallet_recv_codes where user_id = me;
  if c is null or coalesce(p_new, false) then
    c := lpad((floor(random() * 1000000))::int::text, 6, '0');
    insert into public.ha_wallet_recv_codes(user_id, code) values (me, c)
      on conflict (user_id) do update set code = excluded.code, updated_at = now();
  end if;
  return c;
end $$;
grant execute on function public.ha_wallet_my_code(boolean) to authenticated;

-- يلگه المستلم بالمعرّف والكود
create or replace function public.ha_wallet_find_code(p_user text, p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); u text := lower(ltrim(btrim(coalesce(p_user, '')), '@')); c text; r record;
begin
  if me is null then raise exception 'سجّل دخول أولاً'; end if;
  if (select count(*) from public.ha_wallet_code_tries where user_id = me and at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('error', 'غلطت هواية. جرّب بعد ساعة'); end if;
  c := regexp_replace(translate(coalesce(p_code, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '\D', '', 'g');
  select p.id, coalesce(p.full_name, p.username) as name, p.username, p.avatar_url into r
    from public.profiles p join public.ha_wallet_recv_codes k on k.user_id = p.id
   where u <> '' and lower(p.username) = u and k.code = c limit 1;
  if r.id is null then
    insert into public.ha_wallet_code_tries(user_id) values (me);   -- ما نرمي خطأ حتى تنحفظ المحاولة
    return jsonb_build_object('error', 'المعرّف أو الكود غلط');
  end if;
  if r.id = me then return jsonb_build_object('error', 'ما تگدر تحوّل لنفسك'); end if;
  return jsonb_build_object('id', r.id, 'name', r.name, 'username', r.username, 'avatar_url', r.avatar_url);
end $$;
grant execute on function public.ha_wallet_find_code(text, text) to authenticated;

create or replace function public.ha_wallet_send(p_user text, p_code text, p_amount bigint, p_note text default null, p_ref text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t jsonb;
begin
  t := public.ha_wallet_find_code(p_user, p_code);
  if t ? 'error' then return jsonb_build_object('ok', false, 'error', t->>'error'); end if;
  perform set_config('ha.wcode', 'ok', true);
  return public.ha_wallet_pay((t->>'id')::uuid, p_amount, 'transfer', p_ref, p_note);
end $$;
grant execute on function public.ha_wallet_send(text, text, bigint, text, text) to authenticated;

-- التحويل لازم يمر من ha_wallet_send
do $$
declare src text; old_ text := 'if coalesce(p_kind, ''transfer'') not in (''taxi'', ''delivery'', ''shop'', ''service'', ''transfer'') then raise exception ''نوع غلط''; end if;';
begin
  src := pg_get_functiondef('public.ha_wallet_pay(uuid,bigint,text,text,text)'::regprocedure);
  if position('ha.wcode' in src) > 0 or position(old_ in src) = 0 then return; end if;
  execute replace(src, old_, old_ || '
  if coalesce(p_kind, ''transfer'') = ''transfer'' and coalesce(current_setting(''ha.wcode'', true), '''') <> ''ok'' then raise exception ''التحويل يحتاج معرّف وكود المستلم''; end if;');
end $$;

commit;
notify pgrst, 'reload schema';
