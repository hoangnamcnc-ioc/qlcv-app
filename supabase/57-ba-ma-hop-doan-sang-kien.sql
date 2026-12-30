-- THÊM 3 MÃ KPI cho việc trước đây chưa được tính: dự họp, công tác Đoàn/phong trào, sáng kiến. Chạy lại an toàn (mã đã có thì giữ nguyên).
-- Giờ do đơn vị thống nhất 30/12/2026. Điểm = giờ × độ khó; hệ số = điểm ÷ 5.
insert into public.kpi_catalog (code, name, output, grp, points, coef, hours, dept, note) values
('CH.HN.021', 'Dự họp, hội nghị (người tham dự)', 'Giờ họp', 'N1', 1.5, 0.3, 1, null, 'Số lượng = số giờ họp. Chỉ ghi khi được phân công dự; mỗi tháng gộp một nhiệm vụ. Người chuẩn bị tài liệu, làm thư ký dùng mã CH.HN khác, không ghi thêm mã này cho cùng cuộc họp.'),
('CH.DT.001', 'Công tác Đoàn, công đoàn, phong trào', 'Giờ', 'N1', 1.5, 0.3, 1, null, 'Số lượng = số giờ tham gia. Nên tối đa khoảng 8 giờ/tháng, Trưởng phòng kiểm soát khi duyệt.'),
('CH.SK.001', 'Sáng kiến, cải tiến được công nhận', 'Sáng kiến', 'N4', 72, 14.4, 24, null, 'Chỉ tính khi đã có quyết định công nhận; đính kèm quyết định vào nhiệm vụ.')
on conflict (code) do nothing;
