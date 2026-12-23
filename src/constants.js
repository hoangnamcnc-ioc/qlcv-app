// Phòng/Ban — nạp ĐỘNG từ CSDL (bảng departments) lúc khởi động. DEPTS giữ MÃ nội bộ (cái đang lưu trong
// hồ sơ/nhiệm vụ); DEPT_NAME[mã] = tên hiển thị (tự đặt đầy đủ, VD "Phòng HCTH", "Ban Giám đốc").
// Các mảng/đối tượng này được GIỮ NGUYÊN THAM CHIẾU và cập nhật NỘI DUNG tại chỗ (setDepartments) để mọi
// file đã import chúng vẫn thấy dữ liệu mới sau khi re-render — không phải sửa 18 chỗ import.
export const DEFAULT_DEPARTMENTS = [
  { code: "HCTH", name: "Phòng HCTH", color: "#6366f1", ord: 1 },
  { code: "QL-KTDL", name: "Phòng QL-KTDL", color: "#0ea5e9", ord: 2 },
  { code: "HT-NTS", name: "Phòng HT-NTS", color: "#10b981", ord: 3 },
];
export const DEPTS = [];
export const DEPT_COLOR = {};
export const DEPT_NAME = {};
function applyDepartments(list) {
  DEPTS.length = 0;
  for (const k of Object.keys(DEPT_COLOR)) delete DEPT_COLOR[k];
  for (const k of Object.keys(DEPT_NAME)) delete DEPT_NAME[k];
  for (const d of list) { if (!d || !d.code) continue; DEPTS.push(d.code); DEPT_COLOR[d.code] = d.color || "#6366f1"; DEPT_NAME[d.code] = d.name || d.code; }
}
applyDepartments(DEFAULT_DEPARTMENTS); // mặc định để app chạy được ngay cả khi chưa nạp CSDL
export function setDepartments(list) { if (Array.isArray(list) && list.length) applyDepartments([...list].sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0))); }
export const deptLabel = code => DEPT_NAME[code] || code; // tên hiển thị của 1 phòng/ban
export const ROLES_EMP = ["Giám đốc","Phó Giám đốc","Trưởng phòng","Phó trưởng phòng","Chuyên viên","Nhân viên","PT Kế toán","Văn thư","Bảo vệ"];
// Chức vụ LÃNH ĐẠO (Ban Giám đốc) — ẨN khỏi mọi bảng xếp hạng/điểm KPI (không chấm như nhân viên/điều hành).
export const EXEC_ROLES = ["Giám đốc","Phó Giám đốc"];
// Mốc BẮT ĐẦU tính xếp loại/đánh giá chính thức: từ tháng 7/2026. Các tháng trước (T6/2026 là tháng thử nghiệm)
// không đưa vào bảng Xếp loại (dữ liệu sổ điểm vẫn giữ nguyên, chỉ không tính). Muốn đổi mốc thì sửa ở đây.
export const GRADING_START = { year: 2026, month: 7 };
// Ngưỡng điểm xếp loại cuối kỳ (Hoàn thành xuất sắc / tốt / hoàn thành) — chỉnh được ở Quản lý nhân sự > Cấu hình KPI.
export const GRADE_MINS = { excellent: 90, good: 70, pass: 50 };
export function setGradingGlobal(g) {
  if (!g) return;
  const m = /^(\d{4})-(\d{2})$/.exec(g.gradingStart || "");
  if (m) { GRADING_START.year = +m[1]; GRADING_START.month = +m[2]; }
  for (const k of ["excellent", "good", "pass"]) if (Number.isFinite(Number(g[k]))) GRADE_MINS[k] = Number(g[k]);
}
export const inGradingScope = (year, month) => year > GRADING_START.year || (year === GRADING_START.year && month >= GRADING_START.month);
export const isRankable = e => !!e && !e.no_kpi && !EXEC_ROLES.includes(e.role);
// Người được GIAO VIỆC / chọn phối hợp: loại người khoán KPI (no_kpi) VÀ Ban Giám đốc (Giám đốc/Phó Giám đốc)
// NGHỈ VIỆC: nhân viên được ĐÁNH DẤU (employees.left_at = ngày nghỉ) chứ KHÔNG bị xóa → giữ nguyên lịch sử việc/điểm/bình luận.
//  isActive: còn đang làm (dùng cho danh sách giao việc, đầu người phòng, dashboard hiện tại).
//  wasActiveIn(e, năm, tháng 1-12): có còn làm ở ĐẦU tháng đó không (dùng cho báo cáo/xếp hạng theo tháng → người nghỉ vẫn được tính cho những tháng họ còn làm).
export const isActive = e => !!e && !e.left_at;
export const wasActiveIn = (e, y, m1) => !!e && (!e.left_at || e.left_at >= `${y}-${String(m1).padStart(2, "0")}-01`);
export const isAssignable = e => !!e && !e.no_kpi && !EXEC_ROLES.includes(e.role) && isActive(e);
export const VI_MONTHS = ["Tháng 1","Tháng 2","Tháng 3","Tháng 4","Tháng 5","Tháng 6","Tháng 7","Tháng 8","Tháng 9","Tháng 10","Tháng 11","Tháng 12"];
export const VI_DAYS = ["CN","T2","T3","T4","T5","T6","T7"];
export const ROLE_LABELS = {admin:"Quản trị viên",director:"Ban Giám đốc",manager_hcth:"Trưởng phòng",manager:"Trưởng phòng",deputy_manager:"Phó trưởng phòng",staff:"Nhân viên"};
export const ROLE_COLORS = {admin:["#4338ca","#e0e7ff"],director:["#7c3aed","#f3e8ff"],manager_hcth:["#0369a1","#e0f2fe"],manager:["#15803d","#dcfce7"],deputy_manager:["#0f766e","#ccfbf1"],staff:["#92400e","#fef9c3"]};
// TP.HCTH (manager_hcth) đối xử như Trưởng phòng thường (chỉ trong phòng mình) — KHÔNG có quyền xem toàn đơn vị.
export const FULL_ACCESS = ["admin","director"];
export const CAN_CREATE  = ["admin","director","manager_hcth","manager","deputy_manager"];
export const RATING = {xuat_sac:{label:"Xuất sắc",bg:"#fef9c3",col:"#854d0e",icon:"🏆",score:4},tot:{label:"Tốt",bg:"#dcfce7",col:"#15803d",icon:"🌟",score:3},tb:{label:"Trung bình",bg:"#e0e7ff",col:"#4338ca",icon:"⚡",score:2},kem:{label:"Kém",bg:"#fee2e2",col:"#b91c1c",icon:"❌",score:0}};
export const LATE_REASONS = [{value:"overload",label:"Khối lượng quá lớn"},{value:"missing_info",label:"Thiếu thông tin/tài liệu"},{value:"dependency",label:"Phụ thuộc bên khác"},{value:"unexpected",label:"Phát sinh đột xuất"},{value:"other",label:"Lý do khác"}];
export const OVERLOAD_DEFAULT = 5;
// weight = quy đổi 1 lần tạo nhiệm vụ từ mẫu định kỳ thành bao nhiêu "việc" khi tính điểm hiệu suất
// (Hàng ngày lặp lại quá nhiều/quá đơn giản nên tính thấp; tần suất càng thưa, khối lượng dồn mỗi lần
// càng lớn nên tính cao hơn) — xem calcMonthPerf trong useReports.js.
export const FREQUENCIES = [
  {value:"daily",label:"Hàng ngày",days:1,weight:0.25},
  {value:"weekly",label:"Hàng tuần",days:7,weight:1},
  {value:"biweekly",label:"2 tuần/lần",days:14,weight:1.5},
  {value:"monthly",label:"Hàng tháng",days:30,weight:2.5},
  {value:"quarterly",label:"Hàng quý",days:90,weight:3},
  {value:"semiannual",label:"6 tháng/lần",days:182,weight:3},
  {value:"yearly",label:"Hàng năm",days:365,weight:3},
];
export const STATUS = {on_time:{label:"Trong hạn",bg:"#dcfce7",col:"#15803d",dot:"#16a34a"},nearly_due:{label:"Sắp hết hạn",bg:"#fef9c3",col:"#a16207",dot:"#ca8a04"},overdue:{label:"Quá hạn",bg:"#fee2e2",col:"#b91c1c",dot:"#dc2626"},pending_approval:{label:"Chờ duyệt",bg:"#fef3c7",col:"#92400e",dot:"#f59e0b"},completed_late:{label:"Hoàn thành quá hạn",bg:"#fee2e2",col:"#991b1b",dot:"#991b1b"},completed:{label:"Hoàn thành (đã đánh giá)",bg:"#e0e7ff",col:"#4338ca",dot:"#6366f1"}};
export const PRIO = {high:{label:"Cao",bg:"#fee2e2",col:"#b91c1c"},medium:{label:"Trung bình",bg:"#fef9c3",col:"#92400e"},low:{label:"Thấp",bg:"#f1f5f9",col:"#475569"}};
export const STATUS_ORDER = {overdue:0,pending_approval:1,nearly_due:2,on_time:3,completed_late:4,completed:5};
export const LATE_COMPLETION_PENALTY = 2;
export const SUPPORT_CHANNELS = {phone:{label:"Điện thoại",icon:"📞"},zalo:{label:"Zalo",icon:"💬"},email:{label:"Email",icon:"📧"},paht:{label:"Tiếp nhận qua HT PAHT",icon:"🖥️"}};
export const SUPPORT_DIFFICULTY = {hard:{label:"Khó",icon:"🔴",weight:1},medium:{label:"Trung bình",icon:"🟡",weight:0.5},easy:{label:"Nhanh",icon:"🟢",weight:0.25}};
// Tab "Hỗ trợ ND & PAHT" dùng đủ 4 kênh ; tab "Xử lý lỗi TTDL" chỉ Điện thoại/Zalo
export const SUPPORT_CHANNELS_BY_CATEGORY = {support:["phone","zalo","email","paht"],datacenter:["phone","zalo"]};
export const SUPPORT_CONTENT_LABEL = {support:"Nội dung hỗ trợ",datacenter:"Mô tả lỗi"};
export const SUPPORT_CATEGORIES = {support:{label:"Hỗ trợ người dùng và xử lý PAHT",icon:"🎧"},datacenter:{label:"Xử lý lỗi Trung tâm dữ liệu",icon:"🖧"}};
