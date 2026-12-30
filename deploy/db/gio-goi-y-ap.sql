-- Giá trị cũ cất ở schema riêng (không lộ ra API) để khôi phục được.
create schema if not exists qlcv_luu;
create table if not exists qlcv_luu.kpi_truoc_goi_y (code text primary key, coef numeric, points numeric, hours numeric, coef_moi numeric, gio_moi numeric, luc timestamptz default now());
create temp table _doi as select * from _se_doi;
insert into qlcv_luu.kpi_truoc_goi_y (code, coef, points, hours, coef_moi, gio_moi)
  select c.code, c.coef, c.points, c.hours, d.he_so_moi, d.gio from public.kpi_catalog c join _doi d on d.code = c.code
  on conflict (code) do update set coef = excluded.coef, points = excluded.points, hours = excluded.hours, coef_moi = excluded.coef_moi, gio_moi = excluded.gio_moi, luc = now();
update public.kpi_catalog c set hours = d.gio, coef = d.he_so_moi, points = d.diem_moi from _doi d where d.code = c.code;
select count(*) as "Đã áp giờ và hệ số gợi ý cho số mã" from _doi;
