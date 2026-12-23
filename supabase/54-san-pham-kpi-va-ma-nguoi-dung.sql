-- ============================================================
--  54 — Điểm KPI chỉ theo Bảng KPI: gắn sản phẩm cho hỗ trợ người dùng và dự án; nhận diện người bằng MÃ thay vì họ tên
--  Chạy lại nhiều lần vẫn an toàn. Chỉ THÊM cột, không sửa/xóa dữ liệu cũ.
-- ============================================================
alter table public.support_cases add column if not exists catalog_code text;   -- sản phẩm trong kpi_catalog
alter table public.projects      add column if not exists catalog_code text;   -- sản phẩm tính cho người phụ trách chính khi nghiệm thu
alter table public.projects      add column if not exists created_by_id text;  -- users.id người tạo
alter table public.tasks         add column if not exists forwarded_by_id text; -- users.id người chuyển tiếp/bàn giao
notify pgrst, 'reload schema';
