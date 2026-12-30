-- ============================================================
--  56 — Số lượng cho trường hợp hỗ trợ và mẫu việc định kỳ (bước ngân sách / nhiệm vụ khác lưu trong cột steps nên không cần cột)
--  Chạy lại nhiều lần vẫn an toàn. Trống = 1, việc cũ giữ nguyên.
-- ============================================================
alter table public.support_cases       add column if not exists qty numeric;
alter table public.recurring_templates add column if not exists qty numeric;
notify pgrst, 'reload schema';
