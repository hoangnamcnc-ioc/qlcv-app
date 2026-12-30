\pset footer off
select (select count(*) from _se_doi) as "Mã sẽ đổi", (select count(*) from public.kpi_catalog c join _goi_y g on g.ma = c.code) - (select count(*) from _se_doi) as "Mã giữ nguyên (đã sửa trước)",
  (select count(*) from _goi_y g where not exists (select 1 from public.kpi_catalog c where c.code = g.ma)) as "Mã không có trong danh mục";
select code as "Mã", left(name, 45) as "Công việc", coef as "Hệ số cũ", he_so_moi as "Hệ số mới", gio as "Giờ", do_kho as "Độ khó" from _se_doi order by code;
select to_char(m, 'MM/YYYY') as "Tháng CHƯA CHỐT SỔ, điểm sẽ thay đổi", n as "Số việc dùng mã sẽ đổi" from (
  select date_trunc('month', left(t.deadline::text, 10)::date) as m, count(*) as n from public.tasks t join _se_doi d on d.code = t.catalog_code
  where t.deadline::text ~ '^\d{4}-\d{2}-\d{2}' and not coalesce(t.deleted, false) group by 1) x
where m <= date_trunc('month', now()) and not exists (select 1 from public.monthly_scores s where s.year = extract(year from x.m) and s.month = extract(month from x.m)) order by m;
