-- طلب السحب (2027-01-01): زين كاش / سوبر كي / آسيا / زين = رقم موبايل عراقي (07XXXXXXXXX)،
-- ماستر كارد / فيزا = رقم البطاقة أو الحساب من 10 إلى 12 رقم. الأرقام تنحفظ نظيفة (بدون فراغات).
begin;
set local lock_timeout = '15s';
do $$
declare src text; old_ text := 'if char_length(acc) < 4 or char_length(acc) > 60 then raise exception ''اكتب الرقم صح''; end if;';
begin
  src := pg_get_functiondef('public.ha_ref_payout_request(integer,text,text)'::regprocedure);
  if position('ha_payout_acc' in src) > 0 or position(old_ in src) = 0 then return; end if;
  src := replace(src, old_, '/* ha_payout_acc */ acc := translate(acc, ''٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'', ''01234567890123456789''); acc := regexp_replace(acc, ''[^0-9]'', '''', ''g'');
  if p_method = ''mastercard'' then
    if char_length(acc) not between 10 and 12 then raise exception ''رقم الماستر / الفيزا لازم 10 أو 12 رقم''; end if;
  else
    if acc ~ ''^9647[0-9]{9}$'' then acc := ''0'' || substr(acc, 4); end if;
    if acc ~ ''^7[0-9]{9}$'' then acc := ''0'' || acc; end if;
    if acc !~ ''^07[0-9]{9}$'' then raise exception ''اكتب رقم موبايل صحيح (07XXXXXXXXX)''; end if;
  end if;');
  execute src;
end $$;
commit;
notify pgrst, 'reload schema';
