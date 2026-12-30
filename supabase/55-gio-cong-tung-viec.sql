-- ============================================================
--  55 — Form giao việc / tự tạo việc: số lượng, giờ và độ khó cho việc chưa có mã, tỷ lệ của người phối hợp
--  Chạy lại nhiều lần vẫn an toàn. Chỉ THÊM cột; việc cũ để trống nên cách tính cũ giữ nguyên.
-- ============================================================
alter table public.tasks add column if not exists qty numeric;            -- số lượng sản phẩm (trống = 1)
alter table public.tasks add column if not exists est_hours numeric;      -- giờ cho 1 sản phẩm, chỉ dùng khi việc chưa có mã trong Bảng KPI
alter table public.tasks add column if not exists est_difficulty numeric; -- độ khó đi kèm est_hours
alter table public.tasks add column if not exists kpi_reason text;        -- lý do phát sinh và sản phẩm đầu ra của việc chưa có mã
alter table public.tasks add column if not exists kpi_set_by text;        -- lãnh đạo đã chốt giờ và độ khó (trống = chưa chốt, chưa tính điểm)
alter table public.tasks add column if not exists kpi_set_at text;
alter table public.tasks add column if not exists collab_shares text;     -- {"mã nhân viên": phần trăm}; trống = cách cũ (mỗi người phối hợp thêm ½)
notify pgrst, 'reload schema';
