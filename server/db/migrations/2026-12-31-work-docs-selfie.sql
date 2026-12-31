-- 2026-12-31: صورة شخصية (سيلفي) ضمن وثائق السائق والفني.
begin;
set local lock_timeout = '15s';
alter table public.ha_work_docs drop constraint if exists ha_work_docs_kind_check;
alter table public.ha_work_docs add constraint ha_work_docs_kind_check
  check (kind in ('selfie', 'id_front', 'id_back', 'license', 'car_reg', 'shop_license', 'other'));
commit;
notify pgrst, 'reload schema';
