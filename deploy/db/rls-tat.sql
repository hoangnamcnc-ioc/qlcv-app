-- Tắt khóa quyền ghi, trở lại như trước khi chạy rls-bat.sql (không đụng dữ liệu).
begin;
do $$
declare r record;
begin
  for r in select tablename, policyname from pg_policies where schemaname = 'public' and policyname like 'qlcv\_%' loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
  for r in select tablename from pg_tables where schemaname = 'public' and tablename not like '\_%' loop
    execute format('alter table public.%I disable row level security', r.tablename);
  end loop;
end $$;
drop trigger if exists qlcv_chan_tu_duyet on public.tasks;
drop trigger if exists qlcv_luot_cham on public.kpi_common;
commit;
notify pgrst, 'reload schema';
