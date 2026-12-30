// Sơ đồ chức năng theo quy trình (bước 1, bước 2...). Thêm chức năng mới: khai ở FEATURES rồi đặt mã vào bước phù hợp trong FLOWS.
// need: quyền phải có mới hiện (khóa của featureRights). go: { view, personnelTab, repTab, cal } hoặc { act: tên thao tác mở hộp thoại }.
const p = tab => ({ view: "employees", personnelTab: tab }), r = tab => ({ view: "reports", repTab: tab });
export const FEATURES = {
  dashboard: { icon: "📊", label: "Tổng quan", desc: "Số liệu chung, việc sắp hạn, quá hạn", go: { view: "dashboard" } },
  myqueue: { icon: "🗂️", label: "Việc chờ xử lý", desc: "Mọi thứ đang chờ bạn, gom một chỗ", go: { view: "myqueue" } },
  tasks: { icon: "📋", label: "Nhiệm vụ", desc: "Danh sách việc, tiến độ, yêu cầu hoàn thành", go: { view: "tasks" } },
  create: { icon: "➕", label: "Tạo việc", desc: "Giao việc cho nhân viên, chọn sản phẩm KPI", go: { act: "create" }, need: "create" },
  propose: { icon: "➕", label: "Đề xuất việc", desc: "Tự tạo việc, chờ lãnh đạo phòng duyệt", go: { act: "create" }, need: "selfCreate" },
  recurring: { icon: "🔄", label: "Nhiệm vụ định kỳ", desc: "Mẫu việc lặp lại, tự sinh việc theo kỳ", go: { act: "recurring" }, need: "create" },
  handoff: { icon: "🔁", label: "Bàn giao hàng loạt", desc: "Chuyển nhiều việc sang người khác", go: { act: "handoff" }, need: "create" },
  delegation: { icon: "🤝", label: "Ủy quyền duyệt", desc: "Giao người duyệt thay khi vắng mặt", go: { act: "delegation" }, need: "create" },
  workload: { icon: "📊", label: "Khối lượng việc", desc: "Mỗi người đang gánh bao nhiêu việc", go: { view: "workload" } },
  balance: { icon: "⚖️", label: "Cân bằng khối lượng", desc: "So sánh giờ công trong phòng", go: p("balance"), need: "create" },
  investment: { icon: "💰", label: "Nhiệm vụ ngân sách", desc: "Dự án, gói việc theo từng bước", go: { view: "investment" } },
  othertasks: { icon: "📌", label: "Nhiệm vụ khác", desc: "Việc nhiều bước, nhiều người cùng làm", go: { view: "othertasks" } },
  support: { icon: "🎧", label: "Hỗ trợ ND/PAHT, vận hành DC", desc: "Ghi nhận trường hợp hỗ trợ, vận hành", go: { view: "supportcases" } },
  calendar: { icon: "📅", label: "Lịch hạn chót", desc: "Hạn việc trong tháng theo từng người", go: { view: "calendar", cal: "tasks" } },
  duty: { icon: "🗓️", label: "Lịch trực", desc: "Ca trực theo ngày", go: { view: "calendar", cal: "duty" } },
  documents: { icon: "📁", label: "Văn bản", desc: "Văn bản đến, chuyển xử lý, giao thành việc", go: { view: "documents" }, need: "docs" },
  chat: { icon: "💬", label: "Chat", desc: "Nhắn tin trong đơn vị", go: { view: "chat" } },
  search: { icon: "🔍", label: "Tìm kiếm", desc: "Tìm mọi việc, dự án, trường hợp hỗ trợ", go: { act: "search" } },
  me: { icon: "👤", label: "Kết quả của tôi", desc: "Điểm và xếp hạng của chính bạn", go: r("me"), need: "me" },
  monthly: { icon: "📅", label: "Báo cáo tháng", desc: "Điểm từng người, cách tính điểm", go: r("monthly") },
  leaderboard: { icon: "🏆", label: "Xếp hạng", desc: "Xếp hạng nhân viên trong năm", go: r("leaderboard") },
  repCatalog: { icon: "📋", label: "Danh mục việc", desc: "Tổng hợp việc theo danh mục", go: r("catalog") },
  late: { icon: "📊", label: "Nguyên nhân trễ", desc: "Vì sao việc trễ hạn", go: r("late_reasons") },
  ext: { icon: "📅", label: "Gia hạn", desc: "Các việc đã được duyệt gia hạn", go: r("extensions") },
  rejected: { icon: "🚫", label: "Việc tự tạo bị từ chối", desc: "Việc đề xuất không được duyệt", go: r("rejected") },
  grading: { icon: "📑", label: "Xếp loại", desc: "Bảng xếp loại tháng, quý, năm", go: r("grading"), need: "exec" },
  exec: { icon: "🏛️", label: "Điều hành", desc: "Tổng hợp cho lãnh đạo", go: r("exec"), need: "exec" },
  kqnv: { icon: "📄", label: "KQ nhiệm vụ", desc: "Báo cáo kết quả thực hiện nhiệm vụ", go: r("kq_nv"), need: "exec" },
  trends: { icon: "📉", label: "KPI & Xu hướng", desc: "Điểm phòng, nhân viên qua các tháng", go: { view: "kpitrends" }, need: "all" },
  exportCsv: { icon: "📤", label: "Xuất CSV", desc: "Tải danh sách nhiệm vụ ra tệp", go: { act: "export" }, need: "all" },
  profile: { icon: "👤", label: "Hồ sơ nhân sự", desc: "Thêm, sửa, nghỉ việc, thông tin cá nhân", go: p("profile"), need: "top" },
  myProfile: { icon: "👤", label: "Hồ sơ của tôi", desc: "Thông tin cá nhân của bạn", go: p("profile"), need: "notTop" },
  stats: { icon: "📊", label: "Cơ cấu nhân sự", desc: "Giới tính, độ tuổi, trình độ, thâm niên", go: p("stats") },
  depts: { icon: "🏢", label: "Phòng/Ban", desc: "Danh sách phòng, người phụ trách", go: p("depts") },
  users: { icon: "🔐", label: "Tài khoản", desc: "Tạo tài khoản, vai trò, đặt lại mật khẩu", go: { act: "users" }, need: "admin" },
  catalog: { icon: "📚", label: "Danh mục sản phẩm", desc: "Bảng KPI: mã sản phẩm và hệ số", go: p("catalog") },
  kpi: { icon: "⚙️", label: "Cấu hình KPI", desc: "Công thức, mức xếp loại, giờ công năm", go: p("kpi"), need: "top" },
  common: { icon: "📝", label: "Tiêu chí chung", desc: "Chấm 30 điểm tiêu chí chung hằng tháng", go: p("common") },
  phieu: { icon: "📄", label: "Phiếu xếp loại", desc: "Lập phiếu, tải Word để ký", go: p("phieu") },
  password: { icon: "🔑", label: "Đổi mật khẩu", desc: "Đặt mật khẩu riêng, từ 8 ký tự", go: { act: "password" } },
  email: { icon: "✉️", label: "Thư nhắc việc", desc: "Địa chỉ thư nhận nhắc việc mỗi sáng", go: { act: "email" } },
  help: { icon: "📘", label: "Hướng dẫn sử dụng", desc: "Cách dùng từng chức năng", go: { view: "help" } },
  feedback: { icon: "💡", label: "Góp ý", desc: "Gửi góp ý, báo lỗi phần mềm", go: { view: "feedback" } },
  backup: { icon: "💾", label: "Sao lưu & Khôi phục", desc: "Tải bản sao lưu, nạp lại dữ liệu", go: p("backup"), need: "top" },
  activity: { icon: "📜", label: "Nhật ký", desc: "Ai đã làm gì, lúc nào", go: { view: "activity" }, need: "all" },
  security: { icon: "🔐", label: "Bảo mật", desc: "Lịch sử đăng nhập", go: { view: "security" }, need: "admin" },
  chatlearn: { icon: "🧠", label: "Trợ lý học", desc: "Dạy trợ lý hiểu cách hỏi của đơn vị", go: { view: "chatlearn" }, need: "top" },
};
// [tên bước, mô tả, các chức năng, quyền của cả bước (nếu có)]
export const FLOWS = [
  { key: "start", icon: "🚀", title: "Bắt đầu sử dụng", sub: "Khai báo một lần khi mới dùng, chỉnh khi cần", steps: [
    ["Mật khẩu và thư nhắc việc", "Đổi mật khẩu được cấp, khai địa chỉ thư điện tử", ["password", "email"]],
    ["Phòng/Ban, nhân sự, tài khoản", "Khai phòng, thêm nhân sự rồi cấp tài khoản đăng nhập", ["depts", "profile", "users"], "top"],
    ["Bảng KPI và công thức", "Rà mã sản phẩm, hệ số và mức xếp loại trước khi giao việc", ["catalog", "kpi"], "top"],
    ["Mẫu việc định kỳ", "Khai một lần, phần mềm tự sinh việc theo kỳ", ["recurring"]],
    ["Hồ sơ và hướng dẫn", "Kiểm tra thông tin của mình, đọc cách sử dụng", ["myProfile", "help"]],
  ] },
  { key: "daily", icon: "☀️", title: "Việc hằng ngày", sub: "Từ xem việc đến báo hoàn thành", steps: [
    ["Xem việc hôm nay", "Việc sắp hạn, quá hạn và những thứ đang chờ bạn", ["dashboard", "myqueue"]],
    ["Làm việc và cập nhật tiến độ", "Mở việc để cập nhật tiến độ, đính kèm kết quả, xin gia hạn, yêu cầu hoàn thành", ["tasks", "investment", "othertasks"]],
    ["Ghi nhận hỗ trợ và việc phát sinh", "Trường hợp hỗ trợ người dùng, vận hành; việc chưa được giao thì đề xuất", ["support", "propose"]],
    ["Trao đổi và tra cứu", "Nhắn tin, tìm lại việc cũ", ["chat", "search"]],
  ] },
  { key: "assign", icon: "📋", title: "Giao việc và duyệt", sub: "Dành cho lãnh đạo: từ giao việc đến nghiệm thu", need: "create", steps: [
    ["Xem sức làm của từng người", "Ai đang nhiều việc, ai còn trống trước khi giao", ["workload", "balance", "calendar"]],
    ["Giao việc", "Việc thường, việc định kỳ; chọn sản phẩm trong Bảng KPI để được tính điểm", ["create", "recurring"]],
    ["Giao việc nhiều bước", "Dự án ngân sách, việc nhiều người cùng làm", ["investment", "othertasks"]],
    ["Theo dõi, đôn đốc", "Việc sắp hạn, quá hạn, trễ do đâu", ["dashboard", "tasks"]],
    ["Duyệt và nghiệm thu", "Duyệt hoàn thành, gia hạn, việc nhân viên đề xuất; chấm mức nghiệm thu", ["myqueue"]],
    ["Khi vắng mặt hoặc đổi người", "Ủy quyền người duyệt thay, chuyển việc sang người khác", ["delegation", "handoff"]],
  ] },
  { key: "docs", icon: "📁", title: "Văn bản đến", sub: "Từ văn bản đến việc được giao", need: "docs", steps: [
    ["Tiếp nhận và chuyển văn bản", "Xem văn bản mới, chuyển đúng người xử lý", ["documents"]],
    ["Giao thành nhiệm vụ", "Bấm tạo việc ngay trên văn bản để việc và văn bản liên kết với nhau", ["documents"]],
    ["Theo dõi kết quả", "Tiến độ việc đã giao từ văn bản", ["tasks", "calendar"]],
  ] },
  { key: "duty", icon: "🗓️", title: "Lịch và trực", sub: "Hạn việc trong tháng và ca trực", steps: [
    ["Xem hạn việc trong tháng", "Lịch hạn chót theo từng người", ["calendar"]],
    ["Xem lịch trực", "Ca trực của bạn và của đơn vị", ["duty"]],
  ] },
  { key: "month", icon: "📝", title: "Cuối tháng: chấm KPI", sub: "Làm theo thứ tự trước khi chốt sổ điểm", steps: [
    ["Xử lý hết việc còn treo", "Việc chờ duyệt, chưa nghiệm thu, chưa gắn sản phẩm KPI", ["myqueue", "tasks", "catalog"]],
    ["Chấm tiêu chí chung", "Cá nhân tự chấm, rồi lãnh đạo phòng, rồi lãnh đạo Trung tâm", ["common"]],
    ["Kiểm tra điểm", "Xem điểm và cách tính, phản ánh nếu sai", ["me", "monthly"]],
    ["Chốt sổ điểm và xếp loại", "Ban Giám đốc hoặc quản trị chốt sổ để điểm không đổi; mọi người xem được xếp loại", ["grading"]],
    ["Lập phiếu xếp loại", "Dựng phiếu, tải Word để ký", ["phieu"]],
  ] },
  { key: "report", icon: "📈", title: "Báo cáo và điều hành", sub: "Xem kết quả, tìm nguyên nhân", steps: [
    ["Kết quả chung", "Điểm theo tháng, xếp hạng, tổng hợp theo danh mục", ["monthly", "leaderboard", "repCatalog"]],
    ["Tìm nguyên nhân", "Vì sao trễ, gia hạn nhiều, đề xuất bị từ chối", ["late", "ext", "rejected"]],
    ["Báo cáo cho lãnh đạo", "Tổng hợp điều hành, kết quả nhiệm vụ, xu hướng", ["exec", "kqnv", "trends"]],
    ["Xuất số liệu", "Tải danh sách nhiệm vụ để xử lý tiếp", ["exportCsv"]],
  ] },
  { key: "people", icon: "👥", title: "Nhân sự", sub: "Hồ sơ, phòng ban, tài khoản", steps: [
    ["Hồ sơ nhân sự", "Thêm, sửa, nghỉ việc, chuyển phòng", ["profile", "users"], "top"],
    ["Phòng/Ban và cơ cấu", "Danh sách phòng, thống kê nhân sự", ["depts", "stats"]],
  ] },
  { key: "system", icon: "🛠️", title: "Hệ thống", sub: "Sao lưu, theo dõi, hỗ trợ", steps: [
    ["Sao lưu dữ liệu", "Tải bản sao lưu định kỳ và cất ở nơi khác", ["backup"]],
    ["Theo dõi hoạt động", "Thao tác trên hệ thống, lịch sử đăng nhập", ["activity", "security"]],
    ["Trợ lý", "Bổ sung cách hỏi mà trợ lý chưa hiểu", ["chatlearn"]],
    ["Hướng dẫn và góp ý", "Tra cách dùng, gửi góp ý", ["help", "feedback"]],
  ] },
];
export const featureRights = ({ role, employeeId, canCreate, canSelfCreate, canSeeAll, canDocs, canExec }) => {
  const top = ["admin", "director"].includes(role);
  return { create: !!canCreate, selfCreate: !!canSelfCreate, all: !!canSeeAll, docs: !!canDocs, exec: !!canExec, me: !!employeeId, admin: role === "admin", top, notTop: !top };
};
// Chỉ giữ chức năng được phép; bước hoặc quy trình rỗng thì bỏ, số bước đánh lại liên tục
export const flowsFor = rights => {
  const ok = need => !need || !!rights[need];
  return FLOWS.filter(f => ok(f.need)).map(f => ({
    ...f, steps: f.steps.filter(s => ok(s[3]))
      .map(([title, desc, ids]) => ({ title, desc, items: ids.filter(id => ok(FEATURES[id].need)).map(id => ({ id, ...FEATURES[id] })) }))
      .filter(s => s.items.length).map((s, i) => ({ ...s, n: i + 1 })),
  })).filter(f => f.steps.length);
};
