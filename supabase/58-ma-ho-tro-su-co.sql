-- THÊM 6 MÃ KPI dùng chung cho phiếu hỗ trợ người dùng, phản ánh hiện trường và sự cố Trung tâm dữ liệu. Chạy lại an toàn (mã đã có thì giữ nguyên).
-- Giờ tạm tính, đơn vị thống nhất 30/12/2026; các phòng sửa được trong Danh mục sản phẩm. Điểm = giờ × độ khó; hệ số = điểm ÷ 5.
insert into public.kpi_catalog (code, name, output, grp, points, coef, hours, dept, note) values
('CH.HT.001', 'Hỗ trợ người dùng nhanh qua điện thoại, Zalo', 'Lượt hỗ trợ', 'N1', 0.5, 0.1, 0.25, null, 'Số lượng = số lượt. Nhiều lượt cùng loại trong ngày thì ghi một phiếu. Việc đã có mã riêng (ký số, email, SSO) thì dùng mã riêng.'),
('CH.HT.002', 'Hỗ trợ người dùng thông thường (cài đặt, tài khoản, hướng dẫn thao tác)', 'Lượt hỗ trợ', 'N1', 1, 0.2, 0.5, null, 'Số lượng = số lượt. Việc đã có mã riêng (ký số, email, SSO) thì dùng mã riêng.'),
('CH.HT.003', 'Hỗ trợ người dùng phức tạp (điều khiển từ xa, đến tận nơi)', 'Lượt hỗ trợ', 'N2', 5, 1, 2, null, 'Số lượng = số lượt. Ghi rõ nội dung và kết quả xử lý.'),
('CH.HT.004', 'Tiếp nhận, xử lý, trả lời phản ánh hiện trường (PAHT)', 'Phản ánh', 'N1', 1, 0.2, 0.5, null, 'Số lượng = số phản ánh đã trả lời. Báo cáo tháng PAHT dùng mã riêng của phòng.'),
('CH.HT.005', 'Xử lý lỗi thông thường Trung tâm dữ liệu', 'Sự cố', 'N2', 2.5, 0.5, 1, null, 'Số lượng = số lỗi đã khắc phục, kèm nhật ký hoặc ảnh chụp.'),
('CH.HT.006', 'Xử lý sự cố nghiêm trọng Trung tâm dữ liệu', 'Sự cố', 'N3', 12, 2.4, 4, null, 'Sự cố làm gián đoạn dịch vụ. Kèm biên bản hoặc báo cáo khắc phục.')
on conflict (code) do nothing;
