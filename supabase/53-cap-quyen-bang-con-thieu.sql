-- ============================================================
--  53 — Cấp quyền cho bảng chưa có quyền nào (chủ yếu cho MÁY CHỦ TỰ DỰNG)
--  Trên Supabase, bảng mới tạo tự có quyền cho anon/authenticated nên không ai để ý. Máy chủ tự dựng (deploy/) không có
--  "default privileges" → bảng tạo sau bước cấp quyền nền (vd. departments, app_config) bị từ chối mọi thao tác
--  ("Lỗi tạo phòng/ban", cấu hình KPI/giờ công không lưu được).
--  Chỉ đụng tới bảng anon CHƯA có quyền nào (kể cả theo cột) — bảng đã khóa riêng (users, employees…) giữ nguyên.
--  Chạy lại nhiều lần vẫn an toàn. Trên Supabase thật: không thay đổi gì.
-- ============================================================
do $$
declare r record;
begin
  for r in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relname not like '\_%'
  loop
    if not has_any_column_privilege('anon', format('public.%I', r.relname), 'select,insert,update,delete') then
      execute format('grant select, insert, update, delete on public.%I to anon, authenticated', r.relname);
      raise notice 'Đã cấp quyền cho bảng %', r.relname;
    end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
