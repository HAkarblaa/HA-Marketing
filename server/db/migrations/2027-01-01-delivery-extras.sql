-- رسوم التوصيل الإضافية (2027-01-01): صارت صفوف بـ ha_transport_fares (code يبدي بـ +) والأدمن يعدّلها من admin-fares.html.
-- base = مبلغ الرسم بالدينار، active = الخيار يطلع للزبون أو لا. يعتمد على 2027-01-01-transport-fares.sql.
begin;
insert into public.ha_transport_fares(kind, code, icon, label, note, base, sort) values
  ('delivery', '+extraDestination', '📍', 'نقطة تسليم إضافية', null, 1000, 101),
  ('delivery', '+extraPickup', '📦', 'نقطة استلام إضافية', null, 1000, 102),
  ('delivery', '+fragile', '⚠️', 'أغراض قابلة للكسر', null, 750, 103),
  ('delivery', '+package', '📦', 'كل طرد إضافي', null, 500, 104)
on conflict do nothing;
commit;
notify pgrst, 'reload schema';
