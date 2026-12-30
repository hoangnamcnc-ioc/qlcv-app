-- ============================================================
--  KHÓA QUYỀN GHI TRONG CSDL (máy chủ nội bộ) — bật bằng deploy/db/khoa-quyen-ghi.sh, tắt bằng rls-tat.sql.
--  Trước khi bật: ai có khóa công khai (nằm trong trang web) đều đọc/ghi được dữ liệu mà không cần đăng nhập.
--  Sau khi bật: mọi thao tác phải kèm thẻ phiên do /api/session cấp; các bảng nhạy cảm chỉ đúng vai trò mới ghi được.
--  service_role (API, sao lưu) và các hàm đăng nhập/quản trị (security definer) không bị ảnh hưởng. Chạy lại nhiều lần vẫn an toàn.
-- ============================================================
begin;

-- Người đang gọi: lấy theo mã tài khoản trong thẻ, tra vai trò HIỆN TẠI (đổi vai trò/xóa tài khoản có hiệu lực ngay)
create or replace function public.app_uid() returns text language sql stable as $f$
  select nullif(coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'uid', '')
$f$;
create or replace function public.app_role() returns text language sql stable security definer set search_path = public as $f$
  select role::text from public.users where id::text = public.app_uid() and not coalesce(disabled, false)
$f$;
create or replace function public.app_eid() returns text language sql stable security definer set search_path = public as $f$
  select nullif(employee_id::text, '') from public.users where id::text = public.app_uid() and not coalesce(disabled, false)
$f$;
create or replace function public.app_top() returns boolean language sql stable as $f$ select coalesce(public.app_role() in ('admin', 'director'), false) $f$;
create or replace function public.app_lead() returns boolean language sql stable as $f$ select coalesce(public.app_role() in ('admin', 'director', 'manager', 'deputy_manager', 'manager_hcth'), false) $f$;
grant execute on function public.app_uid(), public.app_role(), public.app_eid(), public.app_top(), public.app_lead() to anon, authenticated, service_role;

do $$
declare t text; p record; cond text;
begin
  for p in select tablename, policyname from pg_policies where schemaname = 'public' and policyname like 'qlcv\_%' loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
  for t in select tablename from pg_tables where schemaname = 'public' and tablename not like '\_%' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy qlcv_nen on public.%I as permissive for all to anon, authenticated using (true) with check (true)', t);
    if t = 'login_history' then -- ghi nhận cả lần đăng nhập SAI nên cho thêm dòng không cần thẻ; xem/sửa/xóa chỉ Admin/Giám đốc
      execute 'create policy qlcv_xem on public.login_history as restrictive for select to anon, authenticated using ((select public.app_top()))';
    else
      execute format('create policy qlcv_dang_nhap on public.%I as restrictive for all to anon, authenticated using ((select public.app_role()) is not null) with check ((select public.app_role()) is not null)', t);
    end if;
    cond := case
      when t in ('kpi_catalog', 'monthly_scores', 'employees', 'departments', 'users') then '(select public.app_top())'
      when t = 'tasks' then null -- xem khối riêng bên dưới
      when t in ('recurring_templates', 'approval_delegations') then '(select public.app_lead())'
      when t = 'app_config' then '((select public.app_top()) or ((select public.app_lead()) and key in (''kpi_leave'', ''leave_dates'')))'
      when t = 'kpi_common' then '((select public.app_lead()) or eid = (select public.app_eid()))'
      when t = 'login_history' then '(select public.app_top())'
    end;
    if cond is not null then
      if t <> 'login_history' then execute format('create policy qlcv_them on public.%I as restrictive for insert to anon, authenticated with check (%s)', t, cond); end if;
      execute format('create policy qlcv_sua on public.%I as restrictive for update to anon, authenticated using (%s) with check (%s)', t, cond, cond);
      execute format('create policy qlcv_xoa on public.%I as restrictive for delete to anon, authenticated using (%s)', t, cond);
    end if;
  end loop;
  -- Xóa hẳn nhiệm vụ: chỉ lãnh đạo (nhân viên chỉ chuyển vào thùng rác)
  execute 'create policy qlcv_xoa on public.tasks as restrictive for delete to anon, authenticated using ((select public.app_lead()))';
end $$;

-- Nhiệm vụ: không tự duyệt, tự chấm, tự dời hạn, tự đổi hệ số cho việc của CHÍNH MÌNH
create or replace function public.qlcv_chan_tu_duyet() returns trigger language plpgsql as $f$
declare n jsonb := to_jsonb(new); o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
begin
  if public.app_uid() is null or public.app_top() then return new; end if;
  -- Giờ và độ khó của việc chưa có mã: nhân viên không được chốt, không ai chốt cho mình, trên 16 giờ do Ban Giám đốc
  if coalesce(n->>'kpi_set_by', '') <> '' and (n->>'kpi_set_by' is distinct from o->>'kpi_set_by' or n->>'est_hours' is distinct from o->>'est_hours'
      or n->>'est_difficulty' is distinct from o->>'est_difficulty' or n->>'qty' is distinct from o->>'qty') then
    if public.app_role() = 'staff' or new.eid is not distinct from public.app_eid() then raise exception 'Không được tự chốt giờ và độ khó cho việc của mình'; end if;
    if coalesce((n->>'est_hours')::numeric, 0) * coalesce((n->>'qty')::numeric, 1) > 16 then raise exception 'Việc trên 16 giờ do Ban Giám đốc chốt'; end if;
  end if;
  if tg_op = 'INSERT' then
    if (public.app_role() = 'staff' or new.eid is not distinct from public.app_eid()) and (coalesce(new.completed, false) or coalesce(new.rating, '') <> '') then
      raise exception 'Không được tự tạo việc đã hoàn thành hoặc đã chấm điểm';
    end if;
    if public.app_role() = 'staff' and not coalesce(new.pending_create, false) then raise exception 'Việc nhân viên tự tạo phải chờ lãnh đạo phòng duyệt'; end if;
    return new;
  end if;
  -- Nhân viên không duyệt/chấm việc của bất kỳ ai; lãnh đạo phòng không duyệt/chấm việc của chính mình
  if public.app_role() <> 'staff' and (old.eid is null or old.eid is distinct from public.app_eid()) then return new; end if;
  if coalesce(new.completed, false) and not coalesce(old.completed, false) then raise exception 'Không được tự duyệt hoàn thành việc của mình'; end if;
  if coalesce(new.rating, '') <> '' and new.rating is distinct from old.rating then raise exception 'Không được tự đánh giá việc của mình'; end if;
  if coalesce(old.pending_create, false) or coalesce(old.create_rejected, false) then
    if coalesce(old.pending_create, false) and not coalesce(new.pending_create, false) then raise exception 'Không được tự duyệt việc mình tự tạo'; end if;
    return new;
  end if;
  if new.deadline is distinct from old.deadline then raise exception 'Không được tự dời hạn việc của mình, hãy đề xuất gia hạn'; end if;
  if new.catalog_code is distinct from old.catalog_code or new.weight is distinct from old.weight or n->>'qty' is distinct from o->>'qty'
     or n->>'est_hours' is distinct from o->>'est_hours' or n->>'est_difficulty' is distinct from o->>'est_difficulty' then raise exception 'Không được tự đổi sản phẩm KPI của việc mình'; end if;
  return new;
end $f$;
drop trigger if exists qlcv_chan_tu_duyet on public.tasks;
create trigger qlcv_chan_tu_duyet before insert or update on public.tasks for each row execute function public.qlcv_chan_tu_duyet();

-- Tiêu chí chung: mỗi lượt chấm chỉ đúng người (cá nhân / lãnh đạo phòng / lãnh đạo Trung tâm)
create or replace function public.qlcv_luot_cham() returns trigger language plpgsql as $f$
declare cu public.kpi_common;
begin
  if public.app_uid() is null or public.app_top() then return new; end if;
  select * into cu from public.kpi_common where id = new.id;
  if new.center is distinct from cu.center then raise exception 'Chỉ Ban Giám đốc chấm lượt lãnh đạo Trung tâm'; end if;
  if new.eid = public.app_eid() then
    if new.dept is distinct from cu.dept then raise exception 'Không tự chấm lượt lãnh đạo phòng cho mình'; end if;
  elsif new.self is distinct from cu.self then raise exception 'Không chấm thay lượt cá nhân của người khác';
  end if;
  return new;
end $f$;
drop trigger if exists qlcv_luot_cham on public.kpi_common;
create trigger qlcv_luot_cham before insert or update on public.kpi_common for each row execute function public.qlcv_luot_cham();

commit;
notify pgrst, 'reload schema';
