-- تكتك بطلب التكسي (2027-01-01): نوع جديد بصفحة التكسي يروح لسواق التكتك (dispatchType tuktuk). سعره يتعدل من admin-fares.html.
begin;
insert into public.ha_transport_fares(kind, code, icon, label, note, base, per_km, per_min, sort)
values ('taxi', 'تكتك', '🛺', 'تكتك', 'أرخص للمشاوير القريبة', 750, 400, 15, 4)
on conflict do nothing;
commit;
notify pgrst, 'reload schema';
