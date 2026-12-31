-- 2026-12-31: صفحة «حذف أي شي» للأدمن الرئيسي (admin-delete.html)
-- تختار النوع (متجر، منتج، طلب، فني، إيجار، إعلان بيع، دليل نقل، بطولة، منشور، مجموعة دردشة)، تبحث، وتحذف.
-- الحذف يمسح الشي والأشياء اللي تعتمد عليه؛ واذا عمود بجدول ثاني يأشر عليه ويقبل فراغ، يتفرّغ بدل ما ينمسح الصف (حتى ما تخرب السجلات القديمة).
begin;

create or replace function public.ha_admin_kind_table(p_kind text) returns regclass
language sql immutable as $$
  select case p_kind
    when 'store' then 'public.shop_businesses' when 'product' then 'public.products' when 'shop_order' then 'public.shop_orders'
    when 'provider' then 'public.service_providers' when 'service_request' then 'public.service_requests' when 'service_order' then 'public.orders'
    when 'rental' then 'public.ha_rentals' when 'classified' then 'public.ha_classifieds' when 'transport' then 'public.transport_directory'
    when 'tournament' then 'public.ha_tournaments' when 'post' then 'public.ha_profile_posts' when 'group' then 'public.ha_chat_conversations'
  end::regclass
$$;

create or replace function public.ha_admin_pick_col(p_table regclass, p_cands text[]) returns text
language sql stable as $$
  select c from unnest(p_cands) with ordinality u(c, o)
  where exists (select 1 from pg_attribute a where a.attrelid = p_table and a.attname = u.c and not a.attisdropped and a.attnum > 0)
  order by o limit 1
$$;

create or replace function public.ha_admin_find(p_kind text, p_q text default '') returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare t regclass; tc text; sc text; extra text := ''; out jsonb; q text := btrim(coalesce(p_q, ''));
begin
  perform public.ha_main_admin_check();
  begin t := public.ha_admin_kind_table(p_kind); exception when others then return '[]'::jsonb; end;
  if t is null then raise exception 'نوع غير معروف'; end if;
  tc := public.ha_admin_pick_col(t, array['name','title','full_name','customer_name','body','description','phone']);
  sc := public.ha_admin_pick_col(t, array['phone','location_text','governorate','status','kind','area']);
  if p_kind = 'group' then extra := ' and kind in (''group'',''channel'')'; end if;
  execute format(
    'select coalesce(jsonb_agg(x order by x->>''at'' desc nulls last), ''[]'') from (
       select jsonb_build_object(''id'', id::text, ''title'', left(coalesce(%s::text, ''#'' || id::text), 120), ''sub'', left(coalesce(%s::text, ''''), 80), ''at'', %s) x
       from %s where (%L = '''' or id::text = %L or %s::text ilike %L)%s
       order by %s desc nulls last limit 40) s',
    coalesce(quote_ident(tc), 'null'), coalesce(quote_ident(sc), 'null'),
    case when public.ha_admin_pick_col(t, array['created_at']) is not null then 'created_at' else 'null::timestamptz' end,
    t, q, q, coalesce(quote_ident(tc), 'id'), '%' || q || '%', extra,
    case when public.ha_admin_pick_col(t, array['created_at']) is not null then 'created_at' else 'id' end)
  into out;
  return out;
exception when undefined_table then return '[]'::jsonb;
end $$;
grant execute on function public.ha_admin_find(text, text) to authenticated;

-- يمسح صف وكل اللي يعتمد عليه (لحد 4 مستويات)
create or replace function public.ha_delete_cascade(p_table regclass, p_id text, p_depth int default 0) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; d record; n int := 0; c int;
begin
  if p_depth > 4 then raise exception 'تعقيد كبير بالحذف'; end if;
  for r in
    select c.conrelid::regclass as tbl, a.attname as col, a.attnotnull as nn,
           exists (select 1 from pg_attribute x where x.attrelid = c.conrelid and x.attname = 'id' and not x.attisdropped) as has_id
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and array_length(c.conkey, 1) = 1 and c.confrelid = p_table and c.conrelid <> p_table
  loop
    if not r.nn then
      execute format('update %s set %I = null where %I::text = $1', r.tbl, r.col, r.col) using p_id;
    elsif r.has_id then
      for d in execute format('select id::text as id from %s where %I::text = $1', r.tbl, r.col) using p_id loop
        n := n + public.ha_delete_cascade(r.tbl, d.id, p_depth + 1);
      end loop;
    else
      execute format('delete from %s where %I::text = $1', r.tbl, r.col) using p_id;
      get diagnostics c = row_count; n := n + c;
    end if;
  end loop;
  execute format('delete from %s where id::text = $1', p_table) using p_id;
  get diagnostics c = row_count;
  return n + c;
end $$;
revoke all on function public.ha_delete_cascade(regclass, text, int) from public, anon, authenticated;

create or replace function public.ha_admin_delete(p_kind text, p_id text, p_confirm text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t regclass; n int;
begin
  perform public.ha_main_admin_check();
  if btrim(coalesce(p_confirm, '')) <> 'حذف' then raise exception 'اكتب «حذف» للتأكيد'; end if;
  t := public.ha_admin_kind_table(p_kind);
  if t is null then raise exception 'نوع غير معروف'; end if;
  if p_kind = 'group' and exists (select 1 from public.ha_chat_conversations where id::text = p_id and kind not in ('group','channel')) then
    raise exception 'نگدر نحذف المجموعات والقنوات بس';
  end if;
  n := public.ha_delete_cascade(t, p_id, 0);
  if n = 0 then raise exception 'ما لگيته، يمكن انحذف قبل'; end if;
  insert into public.ha_admin_audit(admin_id, action, target) values (auth.uid(), 'delete_' || p_kind || ':' || p_id, null);
  return jsonb_build_object('ok', true, 'rows', n);
end $$;
grant execute on function public.ha_admin_delete(text, text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
