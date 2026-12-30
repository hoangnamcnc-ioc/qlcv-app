-- Trả lại giá trị cũ; mã nào đã được sửa tiếp SAU khi áp gợi ý thì giữ nguyên.
with x as (update public.kpi_catalog c set coef = o.coef, points = o.points, hours = o.hours from qlcv_luu.kpi_truoc_goi_y o
  where o.code = c.code and c.coef = o.coef_moi and c.hours = o.gio_moi returning 1) select count(*) as "Đã trả lại giá trị cũ cho số mã" from x;
