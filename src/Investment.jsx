import React, { useState, useMemo, useEffect } from "react";
import { supabase } from "./supabase";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { getPreviewUrl, fmtDate } from "./helpers";
import { ViDate } from "./components/ViDate";
import { askConfirm, askPrompt } from "./dialog";
import { CatalogPicker, StepKpiFields } from "./components/KpiCatalog";
import { canJudge, isTop } from "./approvalRules";
import { writeTolerant, saveSteps } from "./dbTolerant";
import { rejectedStep, isOwnStepLocked, isStepScored, hasScoredStep, hasOverdueStep, stepStatus } from "./stepTasks";

const DEPTS = ["HCTH","QL-KTDL","HT-NTS"];
const DEPT_COLOR = {"HCTH":"#6366f1","QL-KTDL":"#0ea5e9","HT-NTS":"#10b981"};
const today=new Date();today.setHours(0,0,0,0);
const pad0=n=>String(n).padStart(2,"0");
// Tính theo giờ địa phương — toISOString() (UTC) bị lệch lùi 1 ngày trước 7h sáng giờ VN
const todayStr=`${today.getFullYear()}-${pad0(today.getMonth()+1)}-${pad0(today.getDate())}`;
const parseJSON=(v,d=[])=>{try{return JSON.parse(v||JSON.stringify(d));}catch{return d;}};

// ───── ĐẦU TƯ: Quy trình & trạng thái ─────
const INV_STEP_STATUS = {pending:{label:"Chưa làm",bg:"#f1f5f9",col:"#64748b"},doing:{label:"Đang làm",bg:"#dbeafe",col:"#1d4ed8"},pending_approval:{label:"Chờ duyệt",bg:"#fef3c7",col:"#92400e"},done:{label:"Hoàn thành (đã đánh giá)",bg:"#dcfce7",col:"#15803d"},skipped:{label:"Bỏ qua",bg:"#f3f4f6",col:"#9ca3af"}};
const STEP_QUALITY = {1:{label:"Trung bình",bg:"#e0e7ff",col:"#4338ca",star:"★"},2:{label:"Tốt",bg:"#eff6ff",col:"#1d4ed8",star:"★★"},3:{label:"Xuất sắc",bg:"#fef9c3",col:"#92400e",star:"★★★"}};
const PROJ_QUALITY_LABELS = ["","Kém","Trung bình","Đạt","Tốt","Xuất sắc"];
const isStepOverdue=s=>{if(!s.end||s.status==="done"||s.status==="skipped")return false;const d=new Date(s.end);d.setHours(0,0,0,0);return d<today;};
const countOverdueSteps=stepsArr=>(stepsArr||[]).filter(isStepOverdue).length;
const FUND_SOURCES = ["Vốn đầu tư công","Chi thường xuyên","Vốn sự nghiệp","Nguồn khác"];
// Phân loại nhiệm vụ ngân sách: Chi Hoạt Động (vận hành thường xuyên) và Chi Mua Sắm (mua sắm tài sản/thiết bị/dịch vụ)
const EXPENSE_TYPES = {operating:{label:"Chi Hoạt Động",icon:"🗂️"},procurement:{label:"Chi Mua Sắm",icon:"🛒"},maintenance:{label:"Chi Bảo Dưỡng Sửa Chữa TSC",icon:"🔧"}};
// 2 mẫu quy trình rút gọn theo giai đoạn chính (có thể sửa/thêm bước khi dùng)
const INV_TEMPLATES = {
  dautu:{name:"Đầu tư công",steps:[
    {phase:"I. CHUẨN BỊ ĐẦU TƯ",content:"Phê duyệt chủ trương đầu tư",lead:"Chủ đầu tư / STC"},
    {phase:"I. CHUẨN BỊ ĐẦU TƯ",content:"Lập, thẩm định, phê duyệt Báo cáo NCKT (BC KT-KT)",lead:"Đơn vị tư vấn / Hội đồng thẩm định"},
    {phase:"I. CHUẨN BỊ ĐẦU TƯ",content:"Khảo sát, lập nhiệm vụ và dự toán chuẩn bị đầu tư",lead:"Chủ đầu tư"},
    {phase:"I. CHUẨN BỊ ĐẦU TƯ",content:"Phê duyệt kế hoạch lựa chọn nhà thầu giai đoạn CBĐT",lead:"Chủ đầu tư"},
    {phase:"II. THỰC HIỆN DỰ ÁN",content:"Thành lập Ban quản lý dự án, mở tài khoản tại kho bạc",lead:"Chủ đầu tư"},
    {phase:"II. THỰC HIỆN DỰ ÁN",content:"Gói thầu tư vấn lập thiết kế chi tiết và dự toán",lead:"Chủ đầu tư / Nhà thầu TV"},
    {phase:"II. THỰC HIỆN DỰ ÁN",content:"Thẩm tra, thẩm định, phê duyệt TKCT và dự toán",lead:"Đơn vị thẩm định"},
    {phase:"II. THỰC HIỆN DỰ ÁN",content:"Đấu thầu các gói thầu thi công",lead:"Chủ đầu tư"},
    {phase:"II. THỰC HIỆN DỰ ÁN",content:"Triển khai thi công / cung cấp hàng hóa",lead:"Nhà thầu trúng thầu"},
    {phase:"III. KẾT THÚC",content:"Nghiệm thu, bàn giao đưa vào sử dụng",lead:"Chủ đầu tư + Nhà thầu"},
    {phase:"III. KẾT THÚC",content:"Thanh, quyết toán dự án",lead:"Chủ đầu tư"},
  ]},
  qt01:{"name": "QT01 · 03 báo giá", "steps": [{"phase": "GĐ CHUẨN BỊ", "content": "Xác định nhóm nhiệm vụ, nguồn kinh phí, giá trị, thẩm quyền phê duyệt nhiệm vụ - dự toán và hình thức lựa chọn nhà thầu", "condition": "Áp dụng trước mọi quy trình nhỏ", "output": "Phiếu xác định thẩm quyền và quy trình áp dụng", "lead": "Giám đốc đơn vị sự nghiệp", "collab": "Kế toán; phòng chuyên môn; hành chính/tài sản", "approver": "Theo bảng chọn quy trình & thẩm quyền", "ctrl": "Nếu không đủ điều kiện áp dụng quy trình nhỏ thì chuyển quy trình cao hơn/cạnh tranh hơn."}, {"phase": "GĐ CHUẨN BỊ", "content": "Kiểm tra Quyết định giao dự toán, xác định có cần phê duyệt nhiệm vụ - dự toán riêng hay không", "condition": "Nếu dự toán đã giao chi tiết: không phê duyệt lại. Nếu chưa chi tiết/phát sinh/điều chỉnh/vượt dự toán: trình phê duyệt theo thẩm quyền", "output": "Phiếu kiểm tra dự toán; hoặc Tờ trình/QĐ phê duyệt nhiệm vụ và dự toán bổ sung nếu cần", "lead": "Giám đốc đơn vị sự nghiệp", "collab": "Kế toán; phòng chuyên môn; Sở/đơn vị dự toán cấp I nếu phải trình", "approver": "Giám đốc đơn vị kiểm tra; cấp có thẩm quyền nếu phải phê duyệt bổ sung", "ctrl": "Không xin phê duyệt lại khi QĐ giao dự toán đã đủ căn cứ. Bước chặn lỗi trước khi triển khai."}, {"phase": "QT01 · 03 BÁO GIÁ", "content": "Lập yêu cầu kỹ thuật/phạm vi công việc và dự toán chi tiết", "condition": "Nhiệm vụ đơn giản; không lập HSMT/HSYC", "output": "Yêu cầu kỹ thuật/phạm vi công việc; dự toán chi tiết", "lead": "Phòng chuyên môn", "collab": "Kế toán; hành chính/tài sản", "approver": "Giám đốc đơn vị duyệt yêu cầu nội bộ", "ctrl": "Yêu cầu không được định hướng nhà cung cấp cụ thể nếu không có căn cứ."}, {"phase": "QT01 · 03 BÁO GIÁ", "content": "Khảo sát thị trường, thu thập tối thiểu 03 báo giá hoặc tài liệu chứng minh giá", "condition": "Khi hàng hóa/dịch vụ có nhiều nhà cung cấp", "output": "03 báo giá; ảnh chụp website/email; bảng tổng hợp giá", "lead": "Phòng chuyên môn/hành chính", "collab": "Kế toán", "approver": "Giám đốc đơn vị kiểm tra/chấp thuận lựa chọn", "ctrl": "Nếu không đủ 03 báo giá phải có giải trình bằng văn bản."}, {"phase": "QT01 · 03 BÁO GIÁ", "content": "Lập biên bản/bảng đánh giá lựa chọn nhà cung cấp", "condition": "Sau khi có báo giá hợp lệ", "output": "Bảng so sánh giá, kỹ thuật, bảo hành, thời gian cung cấp", "lead": "Phòng chuyên môn", "collab": "Kế toán; hành chính/tài sản", "approver": "Giám đốc đơn vị phê duyệt lựa chọn nội bộ", "ctrl": "Không chỉ chọn giá thấp nếu không đáp ứng kỹ thuật/chất lượng."}, {"phase": "QT01 · 03 BÁO GIÁ", "content": "Hoàn thiện hợp đồng/đơn đặt hàng/báo giá được chấp thuận", "condition": "Sau khi chọn nhà cung cấp", "output": "Dự thảo hợp đồng/đơn đặt hàng; phụ lục nếu có", "lead": "Kế toán/hành chính", "collab": "Phòng chuyên môn; nhà cung cấp", "approver": "Giám đốc đơn vị hoặc người được ủy quyền ký", "ctrl": "Kiểm tra điều khoản giao hàng, nghiệm thu, thanh toán, bảo hành."}, {"phase": "QT01 · 03 BÁO GIÁ", "content": "Tiếp nhận hàng hóa/dịch vụ, nghiệm thu và thanh toán", "condition": "Sau khi nhà cung cấp thực hiện", "output": "Biên bản nghiệm thu; hóa đơn; hồ sơ thanh toán", "lead": "Phòng chuyên môn/hành chính", "collab": "Kế toán; nhà cung cấp", "approver": "Giám đốc đơn vị duyệt thanh toán theo quy chế", "ctrl": "Nếu phát sinh tài sản phải ghi tăng/cập nhật sổ tài sản."}]},
  qt02:{"name": "QT02 · CĐT rút gọn", "steps": [{"phase": "GĐ CHUẨN BỊ", "content": "Xác định nhóm nhiệm vụ, nguồn kinh phí, giá trị, thẩm quyền phê duyệt nhiệm vụ - dự toán và hình thức lựa chọn nhà thầu", "condition": "Áp dụng trước mọi quy trình nhỏ", "output": "Phiếu xác định thẩm quyền và quy trình áp dụng", "lead": "Giám đốc đơn vị sự nghiệp", "collab": "Kế toán; phòng chuyên môn; hành chính/tài sản", "approver": "Theo bảng chọn quy trình & thẩm quyền", "ctrl": "Nếu không đủ điều kiện áp dụng quy trình nhỏ thì chuyển quy trình cao hơn/cạnh tranh hơn."}, {"phase": "GĐ CHUẨN BỊ", "content": "Kiểm tra Quyết định giao dự toán, xác định có cần phê duyệt nhiệm vụ - dự toán riêng hay không", "condition": "Nếu dự toán đã giao chi tiết: không phê duyệt lại. Nếu chưa chi tiết/phát sinh/điều chỉnh/vượt dự toán: trình phê duyệt theo thẩm quyền", "output": "Phiếu kiểm tra dự toán; hoặc Tờ trình/QĐ phê duyệt nhiệm vụ và dự toán bổ sung nếu cần", "lead": "Giám đốc đơn vị sự nghiệp", "collab": "Kế toán; phòng chuyên môn; Sở/đơn vị dự toán cấp I nếu phải trình", "approver": "Giám đốc đơn vị kiểm tra; cấp có thẩm quyền nếu phải phê duyệt bổ sung", "ctrl": "Không xin phê duyệt lại khi QĐ giao dự toán đã đủ căn cứ. Bước chặn lỗi trước khi triển khai."}, {"phase": "QT02 · CĐT RÚT GỌN", "content": "Chuẩn bị dự thảo hợp đồng và yêu cầu thực hiện gói thầu", "condition": "Khi đủ điều kiện chỉ định thầu rút gọn", "output": "Dự thảo hợp đồng; yêu cầu phạm vi, chất lượng, tiến độ, giá trị", "lead": "Bên mời thầu/chủ đầu tư", "collab": "Phòng chuyên môn; kế toán", "approver": "Giám đốc đơn vị/chủ đầu tư duyệt gửi nhà thầu", "ctrl": "Dự thảo hợp đồng là tài liệu trung tâm của quy trình rút gọn."}, {"phase": "QT02 · CĐT RÚT GỌN", "content": "Gửi dự thảo hợp đồng cho nhà thầu dự kiến được chỉ định", "condition": "Nhà thầu có khả năng thực hiện gói thầu", "output": "Văn bản/email gửi dự thảo; phản hồi của nhà thầu", "lead": "Bên mời thầu", "collab": "Nhà thầu", "approver": "Giám đốc đơn vị/chủ đầu tư", "ctrl": "Lưu căn cứ lựa chọn nhà thầu dự kiến."}, {"phase": "QT02 · CĐT RÚT GỌN", "content": "Hoàn thiện hợp đồng và hồ sơ trình kết quả chỉ định thầu", "condition": "Sau khi thống nhất nội dung hợp đồng", "output": "Biên bản hoàn thiện; dự thảo QĐ KQLCNT; tờ trình", "lead": "Bên mời thầu", "collab": "Kế toán; phòng chuyên môn; nhà thầu", "approver": "Người có thẩm quyền phê duyệt KQLCNT", "ctrl": "Nếu thuộc hạn mức phải có KHLCNT thì phải duyệt KHLCNT trước."}, {"phase": "QT02 · CĐT RÚT GỌN", "content": "Phê duyệt và công khai kết quả lựa chọn nhà thầu", "condition": "Sau khi hồ sơ trình đầy đủ", "output": "QĐ phê duyệt KQLCNT; thông tin công khai nếu phải", "lead": "Người có thẩm quyền/Bên mời thầu", "collab": "Tư vấn/thẩm định nếu có", "approver": "Người có thẩm quyền phê duyệt KQLCNT", "ctrl": "Kiểm tra yêu cầu công khai trên Hệ thống mạng đấu thầu quốc gia."}, {"phase": "QT02 · CĐT RÚT GỌN", "content": "Ký kết và quản lý thực hiện hợp đồng", "condition": "Sau khi phê duyệt KQLCNT", "output": "Hợp đồng đã ký; kế hoạch thực hiện; hồ sơ quản lý", "lead": "Giám đốc đơn vị/chủ đầu tư", "collab": "Nhà thầu; phòng chuyên môn; kế toán", "approver": "Giám đốc đơn vị/chủ đầu tư ký hợp đồng", "ctrl": "Hợp đồng phải phù hợp QĐ KQLCNT và hồ sơ liên quan."}, {"phase": "QT02 · CĐT RÚT GỌN", "content": "Nghiệm thu, thanh toán, thanh lý", "condition": "Sau khi hoàn thành hợp đồng", "output": "Biên bản nghiệm thu; hồ sơ thanh toán; thanh lý", "lead": "Phòng chuyên môn/kế toán", "collab": "Nhà thầu", "approver": "Giám đốc đơn vị/chủ đầu tư", "ctrl": "Dùng thêm checklist QT06 nếu cần."}]},
  qt03:{"name": "QT03 · CĐT thông thường", "steps": [{"phase": "GĐ CHUẨN BỊ", "content": "Xác định nhóm nhiệm vụ, nguồn kinh phí, giá trị, thẩm quyền phê duyệt nhiệm vụ - dự toán và hình thức lựa chọn nhà thầu", "condition": "Áp dụng trước mọi quy trình nhỏ", "output": "Phiếu xác định thẩm quyền và quy trình áp dụng", "lead": "Giám đốc đơn vị sự nghiệp", "collab": "Kế toán; phòng chuyên môn; hành chính/tài sản", "approver": "Theo bảng chọn quy trình & thẩm quyền", "ctrl": "Nếu không đủ điều kiện áp dụng quy trình nhỏ thì chuyển quy trình cao hơn/cạnh tranh hơn."}, {"phase": "GĐ CHUẨN BỊ", "content": "Kiểm tra Quyết định giao dự toán, xác định có cần phê duyệt nhiệm vụ - dự toán riêng hay không", "condition": "Nếu dự toán đã giao chi tiết: không phê duyệt lại. Nếu chưa chi tiết/phát sinh/điều chỉnh/vượt dự toán: trình phê duyệt theo thẩm quyền", "output": "Phiếu kiểm tra dự toán; hoặc Tờ trình/QĐ phê duyệt nhiệm vụ và dự toán bổ sung nếu cần", "lead": "Giám đốc đơn vị sự nghiệp", "collab": "Kế toán; phòng chuyên môn; Sở/đơn vị dự toán cấp I nếu phải trình", "approver": "Giám đốc đơn vị kiểm tra; cấp có thẩm quyền nếu phải phê duyệt bổ sung", "ctrl": "Không xin phê duyệt lại khi QĐ giao dự toán đã đủ căn cứ. Bước chặn lỗi trước khi triển khai."}, {"phase": "QT03 · CĐT THÔNG THƯỜNG", "content": "Lập hồ sơ yêu cầu/HSYC hoặc tài liệu yêu cầu nhà thầu", "condition": "Khi áp dụng chỉ định thầu thông thường", "output": "HSYC; tiêu chuẩn đánh giá; dự thảo hợp đồng", "lead": "Bên mời thầu/tư vấn đấu thầu", "collab": "Phòng chuyên môn; kế toán", "approver": "Chủ đầu tư/người có thẩm quyền phê duyệt HSYC", "ctrl": "Không dùng quy trình rút gọn nếu hồ sơ cần đánh giá đầy đủ."}, {"phase": "QT03 · CĐT THÔNG THƯỜNG", "content": "Thẩm định và phê duyệt HSYC", "condition": "Khi HSYC thuộc diện phải thẩm định", "output": "Báo cáo thẩm định HSYC; QĐ phê duyệt HSYC", "lead": "Tổ/tư vấn thẩm định", "collab": "Bên mời thầu", "approver": "Người có thẩm quyền phê duyệt HSYC", "ctrl": "Bảo đảm cạnh tranh, năng lực nhà thầu, yêu cầu kỹ thuật."}, {"phase": "QT03 · CĐT THÔNG THƯỜNG", "content": "Phát hành/gửi HSYC cho nhà thầu được đề nghị chỉ định", "condition": "Sau khi HSYC được duyệt", "output": "Văn bản gửi HSYC; xác nhận nhận hồ sơ", "lead": "Bên mời thầu", "collab": "Nhà thầu", "approver": "Bên mời thầu", "ctrl": "Lưu căn cứ lựa chọn nhà thầu được mời."}, {"phase": "QT03 · CĐT THÔNG THƯỜNG", "content": "Nhận, mở và đánh giá hồ sơ đề xuất", "condition": "Theo thời hạn trong HSYC", "output": "Biên bản nhận/mở hồ sơ; báo cáo đánh giá HSĐX", "lead": "Tổ chuyên gia/tư vấn đấu thầu", "collab": "Bên mời thầu", "approver": "Bên mời thầu trình kết quả", "ctrl": "Đánh giá theo tiêu chuẩn đã phê duyệt trong HSYC."}, {"phase": "QT03 · CĐT THÔNG THƯỜNG", "content": "Thương thảo/hoàn thiện hợp đồng nếu cần", "condition": "Nhà thầu đáp ứng HSYC", "output": "Biên bản thương thảo/hoàn thiện hợp đồng", "lead": "Bên mời thầu", "collab": "Nhà thầu; phòng chuyên môn; kế toán", "approver": "Bên mời thầu/chủ đầu tư", "ctrl": "Không thay đổi bản chất phạm vi/gói thầu trái quy định."}, {"phase": "QT03 · CĐT THÔNG THƯỜNG", "content": "Trình, thẩm định, phê duyệt và công khai KQLCNT", "condition": "Sau đánh giá/hoàn thiện", "output": "Tờ trình; báo cáo thẩm định; QĐ KQLCNT; công khai", "lead": "Bên mời thầu/tư vấn thẩm định", "collab": "Tổ chuyên gia; kế toán", "approver": "Người có thẩm quyền phê duyệt KQLCNT", "ctrl": "Công khai theo quy định nếu thuộc trường hợp phải công khai."}, {"phase": "QT03 · CĐT THÔNG THƯỜNG", "content": "Ký hợp đồng, quản lý thực hiện, nghiệm thu và thanh toán", "condition": "Sau KQLCNT", "output": "Hợp đồng; biên bản nghiệm thu; hồ sơ thanh toán; thanh lý", "lead": "Giám đốc đơn vị/chủ đầu tư", "collab": "Nhà thầu; phòng chuyên môn; kế toán", "approver": "Giám đốc đơn vị/chủ đầu tư ký và duyệt thanh toán", "ctrl": "Dùng thêm checklist QT06 nếu cần."}]},
  qt04:{"name": "QT04 · Chào hàng cạnh tranh", "steps": [{"phase": "GĐ CHUẨN BỊ", "content": "Xác định nhóm nhiệm vụ, nguồn kinh phí, giá trị, thẩm quyền phê duyệt nhiệm vụ - dự toán và hình thức lựa chọn nhà thầu", "condition": "Áp dụng trước mọi quy trình nhỏ", "output": "Phiếu xác định thẩm quyền và quy trình áp dụng", "lead": "Giám đốc đơn vị sự nghiệp", "collab": "Kế toán; phòng chuyên môn; hành chính/tài sản", "approver": "Theo bảng chọn quy trình & thẩm quyền", "ctrl": "Nếu không đủ điều kiện áp dụng quy trình nhỏ thì chuyển quy trình cao hơn/cạnh tranh hơn."}, {"phase": "GĐ CHUẨN BỊ", "content": "Kiểm tra Quyết định giao dự toán, xác định có cần phê duyệt nhiệm vụ - dự toán riêng hay không", "condition": "Nếu dự toán đã giao chi tiết: không phê duyệt lại. Nếu chưa chi tiết/phát sinh/điều chỉnh/vượt dự toán: trình phê duyệt theo thẩm quyền", "output": "Phiếu kiểm tra dự toán; hoặc Tờ trình/QĐ phê duyệt nhiệm vụ và dự toán bổ sung nếu cần", "lead": "Giám đốc đơn vị sự nghiệp", "collab": "Kế toán; phòng chuyên môn; Sở/đơn vị dự toán cấp I nếu phải trình", "approver": "Giám đốc đơn vị kiểm tra; cấp có thẩm quyền nếu phải phê duyệt bổ sung", "ctrl": "Không xin phê duyệt lại khi QĐ giao dự toán đã đủ căn cứ. Bước chặn lỗi trước khi triển khai."}, {"phase": "QT04 · CHCT QUA MẠNG", "content": "Lập HSMT chào hàng cạnh tranh qua mạng", "condition": "Gói thầu đáp ứng điều kiện chào hàng cạnh tranh", "output": "HSMT qua mạng; tiêu chuẩn đánh giá; dự thảo hợp đồng", "lead": "Bên mời thầu/tư vấn đấu thầu", "collab": "Phòng chuyên môn; kế toán", "approver": "Chủ đầu tư/người có thẩm quyền phê duyệt HSMT", "ctrl": "Chào hàng cạnh tranh áp dụng gói thầu không quá 05 tỷ đồng."}, {"phase": "QT04 · CHCT QUA MẠNG", "content": "Thẩm định và phê duyệt HSMT", "condition": "Trước khi đăng tải", "output": "Báo cáo thẩm định HSMT; QĐ phê duyệt HSMT", "lead": "Tổ/tư vấn thẩm định", "collab": "Bên mời thầu", "approver": "Người có thẩm quyền phê duyệt HSMT", "ctrl": "HSMT được thẩm định trước khi phê duyệt."}, {"phase": "QT04 · CHCT QUA MẠNG", "content": "Đăng tải thông báo mời thầu và HSMT trên Hệ thống mạng đấu thầu QG", "condition": "Sau khi HSMT được duyệt", "output": "Thông báo mời thầu; HSMT đăng tải", "lead": "Bên mời thầu", "collab": "Tư vấn đấu thầu nếu có", "approver": "Bên mời thầu", "ctrl": "Nhà thầu nộp HSDT trên Hệ thống."}, {"phase": "QT04 · CHCT QUA MẠNG", "content": "Mở thầu qua mạng", "condition": "Sau thời điểm đóng thầu", "output": "Biên bản mở thầu trên Hệ thống", "lead": "Bên mời thầu", "collab": "Tổ chuyên gia", "approver": "Bên mời thầu", "ctrl": "Mở thầu trên Hệ thống trong 02 giờ kể từ thời điểm đóng thầu."}, {"phase": "QT04 · CHCT QUA MẠNG", "content": "Đánh giá HSDT, làm rõ, sửa lỗi/hiệu chỉnh nếu có", "condition": "Sau mở thầu", "output": "Báo cáo đánh giá HSDT; văn bản làm rõ nếu có", "lead": "Tổ chuyên gia/tư vấn đấu thầu", "collab": "Bên mời thầu", "approver": "Bên mời thầu trình KQLCNT", "ctrl": "Đánh giá theo tiêu chuẩn HSMT đã duyệt."}, {"phase": "QT04 · CHCT QUA MẠNG", "content": "Trình, thẩm định, phê duyệt và công khai KQLCNT", "condition": "Sau đánh giá", "output": "Tờ trình; báo cáo thẩm định; QĐ KQLCNT; công khai", "lead": "Bên mời thầu/tư vấn thẩm định", "collab": "Tổ chuyên gia; kế toán", "approver": "Người có thẩm quyền phê duyệt KQLCNT", "ctrl": "Công khai kết quả theo quy định."}, {"phase": "QT04 · CHCT QUA MẠNG", "content": "Hoàn thiện, ký hợp đồng và quản lý thực hiện", "condition": "Sau KQLCNT", "output": "Hợp đồng; hồ sơ quản lý hợp đồng", "lead": "Giám đốc đơn vị/chủ đầu tư", "collab": "Nhà thầu; phòng chuyên môn; kế toán", "approver": "Giám đốc đơn vị/chủ đầu tư ký hợp đồng", "ctrl": "Hợp đồng phù hợp HSMT, HSDT, KQLCNT."}, {"phase": "QT04 · CHCT QUA MẠNG", "content": "Nghiệm thu, thanh toán, thanh lý", "condition": "Sau khi thực hiện hợp đồng", "output": "Biên bản nghiệm thu; hồ sơ thanh toán; thanh lý", "lead": "Phòng chuyên môn/kế toán", "collab": "Nhà thầu", "approver": "Giám đốc đơn vị/chủ đầu tư", "ctrl": "Dùng thêm checklist QT06 nếu cần."}]},
  qt05:{"name": "QT05 · Đấu thầu rộng rãi", "steps": [{"phase": "GĐ CHUẨN BỊ", "content": "Xác định nhóm nhiệm vụ, nguồn kinh phí, giá trị, thẩm quyền phê duyệt nhiệm vụ - dự toán và hình thức lựa chọn nhà thầu", "condition": "Áp dụng trước mọi quy trình nhỏ", "output": "Phiếu xác định thẩm quyền và quy trình áp dụng", "lead": "Giám đốc đơn vị sự nghiệp", "collab": "Kế toán; phòng chuyên môn; hành chính/tài sản", "approver": "Theo bảng chọn quy trình & thẩm quyền", "ctrl": "Nếu không đủ điều kiện áp dụng quy trình nhỏ thì chuyển quy trình cao hơn/cạnh tranh hơn."}, {"phase": "GĐ CHUẨN BỊ", "content": "Kiểm tra Quyết định giao dự toán, xác định có cần phê duyệt nhiệm vụ - dự toán riêng hay không", "condition": "Nếu dự toán đã giao chi tiết: không phê duyệt lại. Nếu chưa chi tiết/phát sinh/điều chỉnh/vượt dự toán: trình phê duyệt theo thẩm quyền", "output": "Phiếu kiểm tra dự toán; hoặc Tờ trình/QĐ phê duyệt nhiệm vụ và dự toán bổ sung nếu cần", "lead": "Giám đốc đơn vị sự nghiệp", "collab": "Kế toán; phòng chuyên môn; Sở/đơn vị dự toán cấp I nếu phải trình", "approver": "Giám đốc đơn vị kiểm tra; cấp có thẩm quyền nếu phải phê duyệt bổ sung", "ctrl": "Không xin phê duyệt lại khi QĐ giao dự toán đã đủ căn cứ. Bước chặn lỗi trước khi triển khai."}, {"phase": "QT05 · ĐẤU THẦU RỘNG RÃI QM", "content": "Lập HSMT đấu thầu rộng rãi qua mạng", "condition": "Gói thầu áp dụng đấu thầu rộng rãi qua mạng", "output": "HSMT qua mạng; tiêu chuẩn đánh giá; dự thảo hợp đồng", "lead": "Bên mời thầu/tư vấn đấu thầu", "collab": "Phòng chuyên môn; kế toán", "approver": "Chủ đầu tư/người có thẩm quyền phê duyệt HSMT", "ctrl": "Dùng khi cần cạnh tranh rộng rãi hoặc không đủ ĐK quy trình khác."}, {"phase": "QT05 · ĐẤU THẦU RỘNG RÃI QM", "content": "Thẩm định và phê duyệt HSMT", "condition": "Trước khi đăng tải", "output": "Báo cáo thẩm định HSMT; QĐ phê duyệt HSMT", "lead": "Tổ/tư vấn thẩm định", "collab": "Bên mời thầu", "approver": "Người có thẩm quyền phê duyệt HSMT", "ctrl": "Bảo đảm HSMT không hạn chế cạnh tranh trái quy định."}, {"phase": "QT05 · ĐẤU THẦU RỘNG RÃI QM", "content": "Đăng tải TBMT, HSMT và tổ chức lựa chọn nhà thầu qua mạng", "condition": "Sau HSMT được duyệt", "output": "Thông báo mời thầu; HSMT; danh sách nhà thầu nộp HSDT", "lead": "Bên mời thầu", "collab": "Tư vấn đấu thầu nếu có", "approver": "Bên mời thầu", "ctrl": "Thực hiện trên Hệ thống mạng đấu thầu quốc gia."}, {"phase": "QT05 · ĐẤU THẦU RỘNG RÃI QM", "content": "Mở thầu qua mạng", "condition": "Sau thời điểm đóng thầu", "output": "Biên bản mở thầu trên Hệ thống", "lead": "Bên mời thầu", "collab": "Tổ chuyên gia", "approver": "Bên mời thầu", "ctrl": "Lưu toàn bộ dữ liệu/hồ sơ trên Hệ thống."}, {"phase": "QT05 · ĐẤU THẦU RỘNG RÃI QM", "content": "Đánh giá HSDT, làm rõ, sửa lỗi/hiệu chỉnh nếu có", "condition": "Sau mở thầu", "output": "Báo cáo đánh giá HSDT; văn bản làm rõ nếu có", "lead": "Tổ chuyên gia/tư vấn đấu thầu", "collab": "Bên mời thầu", "approver": "Bên mời thầu trình KQLCNT", "ctrl": "Đánh giá theo HSMT đã duyệt và pháp luật đấu thầu."}, {"phase": "QT05 · ĐẤU THẦU RỘNG RÃI QM", "content": "Đối chiếu tài liệu, thương thảo/hoàn thiện hợp đồng nếu áp dụng", "condition": "Nhà thầu xếp hạng đáp ứng yêu cầu", "output": "Biên bản đối chiếu; biên bản thương thảo/hoàn thiện", "lead": "Bên mời thầu", "collab": "Nhà thầu; tổ chuyên gia; kế toán", "approver": "Bên mời thầu/chủ đầu tư", "ctrl": "Không làm thay đổi bản chất HSDT/HSMT trái quy định."}, {"phase": "QT05 · ĐẤU THẦU RỘNG RÃI QM", "content": "Trình, thẩm định, phê duyệt và công khai KQLCNT", "condition": "Sau đánh giá/đối chiếu", "output": "Tờ trình; báo cáo thẩm định; QĐ KQLCNT; công khai", "lead": "Bên mời thầu/tư vấn thẩm định", "collab": "Tổ chuyên gia; kế toán", "approver": "Người có thẩm quyền phê duyệt KQLCNT", "ctrl": "Trình, thẩm định, phê duyệt, công khai theo NĐ24."}, {"phase": "QT05 · ĐẤU THẦU RỘNG RÃI QM", "content": "Thông báo kết quả, hoàn thiện, ký hợp đồng và quản lý thực hiện", "condition": "Sau KQLCNT", "output": "Thông báo KQLCNT; hợp đồng; kế hoạch thực hiện", "lead": "Giám đốc đơn vị/chủ đầu tư", "collab": "Nhà thầu; phòng chuyên môn; kế toán", "approver": "Giám đốc đơn vị/chủ đầu tư ký hợp đồng", "ctrl": "Hợp đồng phù hợp QĐ KQLCNT, HSDT, HSMT."}, {"phase": "QT05 · ĐẤU THẦU RỘNG RÃI QM", "content": "Nghiệm thu, thanh toán, thanh lý", "condition": "Sau khi thực hiện hợp đồng", "output": "Biên bản nghiệm thu; hồ sơ thanh toán; thanh lý", "lead": "Phòng chuyên môn/kế toán", "collab": "Nhà thầu", "approver": "Giám đốc đơn vị/chủ đầu tư", "ctrl": "Dùng thêm checklist QT06 nếu cần."}]},
  qt06:{"name": "QT06 · Nghiệm thu - thanh toán", "steps": [{"phase": "QT06 · NGHIỆM THU - THANH TOÁN", "content": "Ban hành/ghi nhận kế hoạch triển khai hợp đồng", "condition": "Sau ký hợp đồng", "output": "Kế hoạch triển khai; lịch giao hàng/thi công/dịch vụ", "lead": "Phòng chuyên môn", "collab": "Nhà thầu; kế toán", "approver": "Giám đốc đơn vị/chủ đầu tư", "ctrl": "Với nhiệm vụ đơn giản có thể là lịch thực hiện trong hợp đồng."}, {"phase": "QT06 · NGHIỆM THU - THANH TOÁN", "content": "Theo dõi tiến độ, chất lượng, khối lượng", "condition": "Trong thời gian thực hiện", "output": "Biên bản làm việc; nhật ký/phiếu theo dõi nếu có", "lead": "Phòng chuyên môn", "collab": "Nhà thầu; tư vấn giám sát nếu có", "approver": "Giám đốc đơn vị/chủ đầu tư chỉ đạo xử lý phát sinh", "ctrl": "Ghi nhận phát sinh kịp thời, không vượt phạm vi nếu chưa duyệt."}, {"phase": "QT06 · NGHIỆM THU - THANH TOÁN", "content": "Nghiệm thu từng phần hoặc nghiệm thu hoàn thành", "condition": "Theo hợp đồng", "output": "Biên bản nghiệm thu; tài liệu kỹ thuật; bàn giao sản phẩm", "lead": "Phòng chuyên môn/hành chính tài sản", "collab": "Kế toán; nhà thầu; tư vấn nếu có", "approver": "Giám đốc đơn vị/chủ đầu tư ký/duyệt nghiệm thu", "ctrl": "Kiểm tra số lượng, chất lượng, cấu hình, bảo hành, chứng từ."}, {"phase": "QT06 · NGHIỆM THU - THANH TOÁN", "content": "Bàn giao đưa vào sử dụng/cập nhật tài sản công", "condition": "Nếu phát sinh tài sản hoặc công trình/hạng mục", "output": "Biên bản bàn giao; ghi tăng/điều chỉnh tài sản; hồ sơ tài sản", "lead": "Hành chính/tài sản", "collab": "Kế toán; phòng chuyên môn", "approver": "Giám đốc đơn vị/chủ đầu tư", "ctrl": "Bắt buộc với tài sản mua mới/cải tạo làm thay đổi thông tin QL."}, {"phase": "QT06 · NGHIỆM THU - THANH TOÁN", "content": "Lập hồ sơ thanh toán", "condition": "Sau nghiệm thu đủ điều kiện", "output": "Đề nghị thanh toán; hóa đơn; nghiệm thu; hợp đồng; chứng từ", "lead": "Kế toán", "collab": "Phòng chuyên môn; nhà thầu", "approver": "Giám đốc đơn vị duyệt chi/thanh toán theo quy chế", "ctrl": "Kiểm soát nguồn, mục lục ngân sách, điều khoản thanh toán."}, {"phase": "QT06 · NGHIỆM THU - THANH TOÁN", "content": "Thanh lý hợp đồng", "condition": "Sau hoàn thành nghĩa vụ hợp đồng", "output": "Biên bản thanh lý hợp đồng", "lead": "Kế toán/phòng chuyên môn", "collab": "Nhà thầu", "approver": "Giám đốc đơn vị/chủ đầu tư ký", "ctrl": "Chỉ thanh lý khi đã xử lý công nợ, bảo hành, tài liệu bàn giao."}, {"phase": "QT06 · NGHIỆM THU - THANH TOÁN", "content": "Quyết toán, lưu hồ sơ và báo cáo", "condition": "Sau thanh toán/thanh lý", "output": "Hồ sơ quyết toán; mục lục hồ sơ lưu; báo cáo nếu cần", "lead": "Kế toán", "collab": "Phòng chuyên môn; hành chính/tài sản", "approver": "Giám đốc đơn vị xác nhận/báo cáo cấp trên nếu yêu cầu", "ctrl": "Lưu theo từng nhiệm vụ/gói thầu, phục vụ kiểm tra, thanh tra."}]}
};
const fmtMoney=n=>{const v=Number(n)||0;return v.toLocaleString("vi-VN")+" đ";};

function ProjectDetail({holidays,catalog,proj,onClose,canManage,getEmp,employees,users,isMobile,onEdit,onDelete,onUpdateSteps,onUpdateProject,onSaveQuality,uploadFiles,uploadingFiles,inp,currentUser,showToast,onProposeExt,onApproveExt,onRejectExt}){
  const steps=parseJSON(proj.steps,[]);
  const [editStep,setEditStep]=React.useState(null);
  const [stepDraft,setStepDraft]=React.useState(null);
  const doneCount=steps.filter(s=>s.status==="done").length;
  const pct=steps.length?Math.round(doneCount/steps.length*100):0;
  // TV2 — Dự báo cán đích: từ NHỊP hoàn thành các bước đã xong (ngày duyệt approved_at), ước tính ngày về đích.
  const projForecast=(()=>{
    const parseVN=s=>{const p=String(s||"").split("/").map(Number);return (p[0]&&p[1]&&p[2])?new Date(p[2],p[1]-1,p[0]):null;};
    const doneDated=steps.filter(s=>s.status==="done"&&s.approved_at).map(s=>parseVN(s.approved_at)).filter(Boolean).sort((a,b)=>a-b);
    const remaining=steps.length-steps.filter(s=>s.status==="done"||s.status==="skipped").length;
    if(doneDated.length<2||remaining<=0)return null;
    const perStep=(doneDated[doneDated.length-1]-doneDated[0])/86400000/(doneDated.length-1);
    if(!(perStep>0))return null;
    const eta=new Date();eta.setHours(0,0,0,0);eta.setDate(eta.getDate()+Math.round(remaining*perStep));
    const dl=proj.deadline?new Date(proj.deadline):null;
    const lateDays=dl&&!isNaN(dl)?Math.round((eta-new Date(dl.setHours(0,0,0,0)))/86400000):null;
    return {etaStr:`${eta.getDate()}/${eta.getMonth()+1}/${eta.getFullYear()}`,perStep:Math.round(perStep*10)/10,remaining,lateDays};
  })();
  const remain=(Number(proj.total_budget)||0)-(Number(proj.spent)||0);
  const lead=getEmp(proj.lead_eid);
  // ── Phân quyền chi tiết ──
  const myEid=currentUser?.employee_id;
  const isBGD=["admin","director"].includes(currentUser?.role); // Ban Giám đốc
  const isProjLead=myEid&&myEid===proj.lead_eid; // Phụ trách chính dự án
  const isCreator=proj.created_by_id?proj.created_by_id===currentUser?.id:proj.created_by===currentUser?.full_name; // Người tạo dự án
  const locked=!!proj.locked; // Dự án đã "Kết thúc" — khóa mọi tương tác cho tới khi Khôi phục
  const prevCleared=idx=>steps.slice(0,idx).every(s=>s.status==="done"||s.status==="skipped"); // bước tuần tự
  const canManageProject=isBGD||isProjLead; // quyền quản lý dự án (dùng cho nút Kết thúc/Khôi phục, kể cả khi đã khóa)
  const canEditProject=canManageProject&&!locked; // Sửa dự án + thêm bước (bị khóa khi đã kết thúc)
  const canDeleteProject=isCreator&&!locked&&(isBGD||!hasScoredStep(steps,"end",today)); // Chỉ người tạo được xóa; đã có bước vào điểm KPI thì phải là BGĐ
  const canEditStep=(s)=>!locked&&(isBGD||isProjLead||(myEid&&s.lead_eid===myEid)); // Sửa bước: BGĐ, PT chính, hoặc chủ trì bước đó
  // Duyệt hoàn thành bước: chỉ BGĐ hoặc Trưởng/Phó phòng đúng đơn vị của dự án — không phải người chủ trì tự duyệt
  const myDept=getEmp(myEid)?.dept;
  const isDeptManager=["manager","deputy_manager","manager_hcth"].includes(currentUser?.role)&&myDept===proj.dept;
  const canApproveStep=s=>!locked&&(isBGD||(isDeptManager&&canJudge(currentUser,getEmp(s.lead_eid)))); // không tự duyệt; bước Trưởng phòng chủ trì do BGĐ duyệt
  // Đề xuất gia hạn ngày kết thúc 1 bước: chỉ người chủ trì bước đó, khi bước đã có ngày kết thúc và chưa xong;
  // duyệt/từ chối dùng lại canApproveStep (giống quyền duyệt bước hoàn thành hiện có), để nhất quán.
  const canProposeStepExt=s=>myEid&&myEid===s.lead_eid&&s.status!=="done"&&!!s.end&&!s.ext_proposed&&!locked;
  const [stepExtRequestModal,setStepExtRequestModal]=React.useState(null); // idx
  const [stepExtDate,setStepExtDate]=React.useState("");
  const [stepExtReason,setStepExtReason]=React.useState("");
  const openStepExtRequest=idx=>{setStepExtRequestModal(idx);setStepExtDate(steps[idx].end||"");setStepExtReason("");};
  const submitStepExtRequest=async()=>{
    const idx=stepExtRequestModal;const s=steps[idx];
    if(!stepExtDate||(s.end&&stepExtDate<=s.end)){showToast&&showToast("Ngày đề xuất phải muộn hơn ngày kết thúc hiện tại","error");return;}
    if(stepExtReason.trim().length<5){showToast&&showToast("Vui lòng nêu rõ lý do xin gia hạn","error");return;}
    const ns=steps.map((st,i)=>i===idx?{...st,ext_proposed:stepExtDate,ext_reason:stepExtReason.trim(),ext_requested_by:currentUser.full_name,ext_requested_at:new Date().toLocaleString("vi-VN")}:st);
    if(!await onUpdateSteps(proj,ns))return;
    showToast&&showToast("Đã gửi đề xuất gia hạn bước");
    setStepExtRequestModal(null);setStepExtDate("");setStepExtReason("");
  };
  const [stepExtDecideModal,setStepExtDecideModal]=React.useState(null); // {idx,mode}
  const [stepExtDecideDate,setStepExtDecideDate]=React.useState("");
  const [stepExtDecideNote,setStepExtDecideNote]=React.useState("");
  const openStepExtApprove=idx=>{setStepExtDecideModal({idx,mode:"approve"});setStepExtDecideDate(steps[idx].ext_proposed||"");setStepExtDecideNote("");};
  const openStepExtReject=idx=>{setStepExtDecideModal({idx,mode:"reject"});setStepExtDecideDate("");setStepExtDecideNote("");};
  const confirmStepExtDecision=async()=>{
    if(!stepExtDecideModal)return;
    const{idx,mode}=stepExtDecideModal;const s=steps[idx];
    if(mode==="reject"){
      if(stepExtDecideNote.trim().length<5){showToast&&showToast("Vui lòng nêu rõ lý do từ chối","error");return;}
      const ns=steps.map((st,i)=>i===idx?{...st,ext_proposed:null,ext_reason:null,ext_requested_by:null,ext_requested_at:null}:st);
      if(!await onUpdateSteps(proj,ns))return;
      showToast&&showToast("Đã từ chối đề xuất gia hạn bước");
    }else{
      if(!stepExtDecideDate){showToast&&showToast("Vui lòng chọn ngày duyệt","error");return;}
      if(stepExtDecideDate>s.ext_proposed){showToast&&showToast("Không thể duyệt ngày muộn hơn ngày đề xuất","error");return;}
      if(stepExtDecideDate!==s.ext_proposed&&stepExtDecideNote.trim().length<5){showToast&&showToast("Bạn chọn ngày ngắn hơn đề xuất, vui lòng nêu rõ lý do","error");return;}
      const ns=steps.map((st,i)=>i===idx?{...st,end:stepExtDecideDate,ext_proposed:null,ext_reason:null,ext_requested_by:null,ext_requested_at:null}:st);
      if(!await onUpdateSteps(proj,ns))return;
      showToast&&showToast("Đã duyệt gia hạn bước");
    }
    setStepExtDecideModal(null);setStepExtDecideDate("");setStepExtDecideNote("");
  };
  const setStepStatus=(idx,status)=>{
    if(status==="done"){
      // Không tự hoàn thành: chuyển sang chờ duyệt, TP/PP/BGĐ sẽ duyệt + đánh giá
      onUpdateSteps(proj,steps.map((s,i)=>i===idx?{...s,status:"pending_approval",requested_by:currentUser.full_name,requested_at:new Date().toLocaleDateString("vi-VN")}:s));
      return;
    }
    onUpdateSteps(proj,steps.map((s,i)=>i===idx?{...s,status}:s));
  };
  const rejectStepRequest=async(idx)=>{
    const reason=await askPrompt("Trả lại bước này để làm lại?\n\n• Người chủ trì bị trừ điểm chất lượng KPI cho mỗi lần làm lại.\n• Hạn được cộng bù thời gian chờ duyệt.\n\nLý do trả lại (bắt buộc, ít nhất 5 ký tự):","",{okText:"Trả lại"});
    if(reason===null)return;
    if(reason.trim().length<5){showToast&&showToast("Chưa trả lại: cần nêu rõ lý do (ít nhất 5 ký tự)","error");return;}
    await onUpdateSteps(proj,steps.map((s,i)=>i===idx?rejectedStep(s,"end",{reason:reason.trim(),by:currentUser.full_name,holidays}):s));
  };
  // Ngày kết thúc và người chủ trì của bước MÌNH đang chủ trì: chỉ đổi qua "Đề xuất gia hạn" hoặc BGĐ
  const stepLocked=s=>isOwnStepLocked(s,"end",myEid,isBGD);
  const canRemoveStep=idx=>isBGD||!isStepScored(steps,idx,"end",today,locked);
  const canSkip=idx=>canApproveStep(steps[idx])||stepStatus(steps,idx,steps[idx].end,today,locked)!=="overdue";
  const [openComment,setOpenComment]=React.useState(null);
  const [cmtText,setCmtText]=React.useState("");
  const [cmtFiles,setCmtFiles]=React.useState([]);
  // ── Đánh giá chất lượng bước (khi duyệt) ──
  const [stepQualityPopup,setStepQualityPopup]=React.useState(null); // {idx, quality:1-3, note:""}
  const confirmStepDone=async(idx)=>{
    const q=stepQualityPopup;
    if(!q)return;
    if(!q.quality){showToast&&showToast("Vui lòng chọn mức đánh giá","error");return;}
    if(q.quality===1&&(q.note||"").trim().length<10){showToast&&showToast("Chấm Trung bình cần ghi rõ nhận xét (ít nhất 10 ký tự)","error");return;}
    const ns=steps.map((s,i)=>i===idx?{...s,status:"done",quality:q.quality,quality_note:q.note,quality_at:new Date().toLocaleDateString("vi-VN"),approved_by:currentUser.full_name,approved_at:new Date().toLocaleDateString("vi-VN")}:s);
    if(!await onUpdateSteps(proj,ns))return;
    setStepQualityPopup(null);
  };
  // ── Đánh giá tổng thể dự án ──
  const [projQualityModal,setProjQualityModal]=React.useState(false);
  const [projQForm,setProjQForm]=React.useState({rating:0,note:"",on_time:true,on_budget:true});
  const addStepComment=async(idx)=>{if(!cmtText.trim()&&cmtFiles.length===0)return;const c={by:currentUser.full_name,text:cmtText.trim(),files:cmtFiles,at:new Date().toLocaleString("vi-VN")};const ns=steps.map((s,i)=>i===idx?{...s,comments:[...(s.comments||[]),c]}:s);if(!await onUpdateSteps(proj,ns))return;setCmtText("");setCmtFiles([]);};
  const openEditStep=(s,idx)=>{setEditStep(idx);setStepDraft({...s});};
  const saveStep=async()=>{const ns=steps.map((s,i)=>i===editStep?stepDraft:s);if(!await onUpdateSteps(proj,ns))return;setEditStep(null);setStepDraft(null);};
  const deleteStep=async idx=>{if(!await askConfirm("Xóa bước này?"))return;const ns=steps.filter((_,i)=>i!==idx).map((s,i)=>({...s,id:i+1}));if(!await onUpdateSteps(proj,ns))return;};
  const addStep=async()=>{const ns=[...steps,{id:steps.length+1,phase:steps.length?steps[steps.length-1].phase:"",content:"Bước mới",condition:"",output:"",collab:"",approver:"",ctrl:"",lead:"",lead_eid:"",collab_eids:[],status:"pending",start:"",end:"",note:"",attachments:[]}].map((s,i)=>({...s,id:i+1}));if(!await onUpdateSteps(proj,ns))return;setEditStep(ns.length-1);setStepDraft(ns[ns.length-1]);};
  const insertStepAfter=async(idx)=>{const newStep={phase:steps[idx]?.phase||"",content:"Bước mới",condition:"",output:"",collab:"",approver:"",ctrl:"",lead:"",lead_eid:"",collab_eids:[],status:"pending",start:"",end:"",note:"",attachments:[]};const ns=[...steps.slice(0,idx+1),newStep,...steps.slice(idx+1)].map((s,i)=>({...s,id:i+1}));if(!await onUpdateSteps(proj,ns))return;setEditStep(idx+1);setStepDraft(ns[idx+1]);};
  const phases=[...new Set(steps.map(s=>s.phase))];
  return(<div onClick={onClose} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:60,padding:isMobile?"12px 8px":16}}>
    <div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:760,maxHeight:"85vh",overflowY:"auto",boxShadow:"0 12px 40px rgba(0,0,0,0.2)"}}>
      <div style={{padding:"16px 20px",borderBottom:"1px solid #e5e7eb",display:"flex",justifyContent:"space-between",alignItems:"flex-start",position:"sticky",top:0,background:"#fff",zIndex:2}}>
        <div style={{flex:1}}><div style={{fontWeight:700,fontSize:16,marginBottom:4}}>{proj.name}</div><div style={{display:"flex",gap:6,flexWrap:"wrap"}}><span style={{fontSize:11,background:"#eef2ff",color:"#4338ca",padding:"2px 8px",borderRadius:8}}>{proj.fund_source}</span>{proj.leader_id&&(users||[]).find(u=>u.id===proj.leader_id)&&<span style={{fontSize:11,background:"#fef3c7",color:"#92400e",padding:"2px 8px",borderRadius:8}}>⭐ LĐ: {(users||[]).find(u=>u.id===proj.leader_id)?.full_name}</span>}{lead&&<span style={{fontSize:11,background:"#eef2ff",color:"#4338ca",padding:"2px 8px",borderRadius:8}}>👤 PT: {lead.name}</span>}</div>{parseJSON(proj.member_eids,[]).length>0&&<div style={{fontSize:11,color:"#15803d",marginTop:6}}>🤝 Thành viên: {parseJSON(proj.member_eids,[]).map(id=>getEmp(id)?.name).filter(Boolean).join(", ")}</div>}</div>
        <button onClick={onClose} style={{background:"none",border:"none",cursor:"pointer",fontSize:20,color:"#9ca3af",marginLeft:8}}>✕</button>
      </div>
      <div style={{padding:20}}>
        {locked&&<div style={{marginBottom:16,padding:"10px 14px",borderRadius:8,background:"#fef9c3",border:"1px solid #fde68a",color:"#92400e",fontSize:13,display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><span>🔒 <b>Dự án đã kết thúc</b> — đang khóa, không thao tác được.{canManageProject?" Bấm Khôi phục để mở lại.":""}</span>{canManageProject&&<button onClick={()=>onUpdateProject(proj,{locked:false})} style={{padding:"5px 12px",border:"1px solid #16a34a",borderRadius:7,background:"#f0fdf4",color:"#15803d",cursor:"pointer",fontSize:12.5,fontWeight:600}}>🔓 Khôi phục dự án</button>}</div>}
        <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr 1fr":"repeat(4,1fr)",gap:10,marginBottom:16}}>
          <div style={{background:"#eff6ff",borderRadius:10,padding:12}}><div style={{fontSize:11,color:"#6b7280"}}>Tổng mức ĐT</div><div style={{fontSize:15,fontWeight:700,color:"#1e40af"}}>{fmtMoney(proj.total_budget)}</div></div>
          <div style={{background:"#fffbeb",borderRadius:10,padding:12}}><div style={{fontSize:11,color:"#6b7280"}}>Đã chi</div><div style={{fontSize:15,fontWeight:700,color:"#b45309"}}>{fmtMoney(proj.spent)}</div></div>
          <div style={{background:"#f0fdf4",borderRadius:10,padding:12}}><div style={{fontSize:11,color:"#6b7280"}}>Còn lại</div><div style={{fontSize:15,fontWeight:700,color:remain<0?"#dc2626":"#15803d"}}>{fmtMoney(remain)}</div></div>
          <div style={{background:"#f5f3ff",borderRadius:10,padding:12}}><div style={{fontSize:11,color:"#6b7280"}}>Tiến độ</div><div style={{fontSize:15,fontWeight:700,color:"#6d28d9"}}>{pct}%</div></div>
        </div>
        {parseJSON(proj.budget_log,[]).length>0&&(
          <div style={{marginBottom:16,padding:"10px 14px",background:"#fffbeb",borderRadius:10,border:"1px solid #fde68a"}}>
            <div style={{fontSize:12,fontWeight:700,color:"#92400e",marginBottom:8}}>💰 Lịch sử thay đổi ngân sách ({parseJSON(proj.budget_log,[]).length})</div>
            <div style={{maxHeight:120,overflowY:"auto",display:"flex",flexDirection:"column",gap:4}}>
              {parseJSON(proj.budget_log,[]).slice().reverse().map((l,i)=>(
                <div key={i} style={{fontSize:12,padding:"5px 10px",background:"#fff",borderRadius:6,borderLeft:"3px solid #f59e0b"}}>
                  <span style={{fontWeight:600,color:"#92400e"}}>{l.field}</span>: {fmtMoney(l.from)} → <b>{fmtMoney(l.to)}</b>
                  <span style={{color:"#9ca3af",marginLeft:8}}>— {l.by} · {l.at}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        <div style={{marginBottom:16,padding:"12px 14px",background:proj.ext_proposed?"#eff6ff":"#f8fafc",borderRadius:10,border:"1px solid "+(proj.ext_proposed?"#bfdbfe":"#e5e7eb")}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8}}>
            <div style={{fontSize:12,fontWeight:700,color:"#374151"}}>📅 Hạn hoàn thành: <span style={{fontWeight:400}}>{fmtDate(proj.deadline)||"— (chưa đặt)"}</span></div>
            {!proj.ext_proposed&&isProjLead&&pct<100&&!locked&&<button onClick={onProposeExt} style={{padding:"5px 10px",border:"1px solid #93c5fd",borderRadius:7,background:"#eff6ff",color:"#1d4ed8",cursor:"pointer",fontSize:12,fontWeight:600}}>📅 Đề xuất gia hạn</button>}
          </div>
          {proj.ext_proposed&&(<div style={{marginTop:8}}>
            <div style={{fontSize:12,color:"#1d4ed8"}}>{proj.ext_requested_by} đề xuất gia hạn đến <b>{proj.ext_proposed}</b> lúc {proj.ext_requested_at}</div>
            {proj.ext_reason&&<div style={{fontSize:12,color:"#1e3a8a",marginTop:6,fontStyle:"italic",background:"#dbeafe",padding:"6px 10px",borderRadius:6}}>"{proj.ext_reason}"</div>}
            {isBGD?(
              <div style={{display:"flex",gap:8,marginTop:10}}>
                <button onClick={onApproveExt} style={{flex:1,padding:"8px",background:"#059669",color:"#fff",border:"none",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:600}}>✅ Duyệt gia hạn</button>
                <button onClick={onRejectExt} style={{flex:1,padding:"8px",border:"1px solid #fca5a5",borderRadius:8,background:"#fff0f0",color:"#dc2626",cursor:"pointer",fontSize:13}}>✖ Từ chối</button>
              </div>
            ):(<div style={{fontSize:12,color:"#9ca3af",marginTop:8}}>Chờ Ban Giám đốc duyệt</div>)}
          </div>)}
        </div>
        {proj.note&&<div style={{fontSize:13,color:"#475569",background:"#f8fafc",padding:"10px 14px",borderRadius:8,marginBottom:16}}>📝 {proj.note}</div>}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
          <div style={{fontWeight:600,fontSize:14}}>📋 Quy trình thực hiện ({doneCount}/{steps.length}){countOverdueSteps(steps)>0&&<span style={{marginLeft:8,fontSize:11,background:"#fee2e2",color:"#b91c1c",padding:"2px 8px",borderRadius:8,fontWeight:600}}>⚠ {countOverdueSteps(steps)} bước trễ hạn</span>}</div>
          {canEditProject&&<button onClick={addStep} style={{padding:"5px 12px",border:"1px solid #86efac",borderRadius:7,background:"#f0fdf4",cursor:"pointer",fontSize:12,color:"#15803d"}}>+ Thêm bước</button>}
        </div>
        <div style={{height:6,background:"#e5e7eb",borderRadius:6,overflow:"hidden",marginBottom:projForecast?8:16}}><div style={{height:"100%",width:pct+"%",background:pct===100?"#16a34a":"#3b82f6",borderRadius:6}}/></div>
        {projForecast&&<div style={{marginBottom:16,padding:"8px 12px",borderRadius:8,fontSize:12.5,lineHeight:1.6,background:projForecast.lateDays>0?"#fff7ed":"#f0f9ff",border:"1px solid "+(projForecast.lateDays>0?"#fed7aa":"#bae6fd"),color:projForecast.lateDays>0?"#9a3412":"#075985"}}>🔮 <b>Dự báo cán đích:</b> với nhịp ~{projForecast.perStep} ngày/bước, còn {projForecast.remaining} bước → dự kiến xong ~<b>{projForecast.etaStr}</b>.{projForecast.lateDays>0?` ⚠ Có thể TRỄ hạn ~${projForecast.lateDays} ngày.`:projForecast.lateDays!=null?" ✓ Nhịp này kịp hạn.":""}</div>}
        {phases.map(phase=>(<div key={phase} style={{marginBottom:16}}>
          {phase&&<div style={{fontSize:12,fontWeight:700,color:"#1e3a8a",background:"#eff6ff",padding:"6px 12px",borderRadius:6,marginBottom:8}}>{phase}</div>}
          <div style={{display:"flex",flexDirection:"column",gap:8}}>
            {steps.map((s,idx)=>s.phase===phase&&(<div key={idx} style={{border:"1px solid "+(isStepOverdue(s)?"#fca5a5":"#e5e7eb"),borderRadius:8,padding:"10px 12px",background:isStepOverdue(s)?"#fff5f5":(s.status==="done"?"#f0fdf4":"#fff")}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8}}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:15,fontWeight:600,marginBottom:4}}>{s.id}. {s.content}</div>
                  {s.condition&&<div style={{fontSize:13,color:"#92400e",marginTop:3,background:"#fffbeb",padding:"4px 10px",borderRadius:6}}>📌 Điều kiện: {s.condition}</div>}
                  {s.output&&<div style={{fontSize:13,color:"#0369a1",marginTop:3}}>📄 Sản phẩm: {s.output}</div>}
                  {s.lead&&<div style={{fontSize:13,color:"#6b7280",marginTop:3}}>🏢 Chủ trì: {s.lead}</div>}
                  {s.collab&&<div style={{fontSize:13,color:"#6b7280",marginTop:3}}>🤝 Phối hợp: {s.collab}</div>}
                  {s.approver&&<div style={{fontSize:13,color:"#7c3aed",marginTop:3}}>✍️ Cấp phê duyệt/ký: {s.approver}</div>}
                  {s.ctrl&&<div style={{fontSize:13,color:"#b91c1c",marginTop:3,fontStyle:"italic"}}>⚠️ {s.ctrl}</div>}
                  {s.lead_eid&&getEmp(s.lead_eid)&&<div style={{fontSize:13,color:"#1d4ed8",marginTop:3}}>👤 Người chủ trì: <b>{getEmp(s.lead_eid)?.name}</b></div>}
                  {(s.collab_eids||[]).length>0&&<div style={{fontSize:13,color:"#15803d",marginTop:3}}>👥 TV phối hợp: {(s.collab_eids||[]).map(id=>getEmp(id)?.name).filter(Boolean).join(", ")}</div>}
                  {(s.start||s.end)&&<div style={{fontSize:13,color:"#6b7280",marginTop:3}}>📅 {fmtDate(s.start)||"?"} → {fmtDate(s.end)||"?"}</div>}
                  {s.note&&<div style={{fontSize:13,color:"#475569",marginTop:3,fontStyle:"italic"}}>{s.note}</div>}
                  {s.reject_note&&s.status==="doing"&&<div style={{fontSize:12,color:"#991b1b",marginTop:3,background:"#fff5f5",padding:"4px 10px",borderRadius:6}}>↩ {s.rejected_by} trả lại ngày {s.rejected_at}: "{s.reject_note}"</div>}
                  {s.status==="pending_approval"&&s.requested_by&&<div style={{fontSize:12,color:"#92400e",marginTop:3,background:"#fffbeb",padding:"4px 10px",borderRadius:6}}>📨 {s.requested_by} yêu cầu duyệt · {s.requested_at}</div>}
                  {s.ext_proposed&&<div style={{fontSize:12,color:"#1d4ed8",marginTop:3,background:"#eff6ff",padding:"4px 10px",borderRadius:6}}>📅 {s.ext_requested_by} đề xuất gia hạn đến {fmtDate(s.ext_proposed)}{s.ext_reason?` — "${s.ext_reason}"`:""}</div>}
                  {s.status==="done"&&s.quality_note&&<div style={{fontSize:12,color:"#15803d",marginTop:3,background:"#f0fdf4",padding:"4px 10px",borderRadius:6}}>✅ Đánh giá: {s.quality_note}{s.approved_by&&<span style={{opacity:0.7}}> — duyệt bởi {s.approved_by} · {s.approved_at}</span>}</div>}
                  {(s.attachments||[]).length>0&&<div style={{display:"flex",flexWrap:"wrap",gap:4,marginTop:6}}>{(s.attachments||[]).map((f,fi)=><a key={fi} href={getPreviewUrl(f.url,f.name)} target="_blank" rel="noreferrer" style={{fontSize:11,background:"#eef2ff",color:"#4338ca",padding:"2px 8px",borderRadius:6,textDecoration:"none"}}>📎 {f.name}</a>)}</div>}
                </div>
                <div style={{display:"flex",flexDirection:"column",gap:4,alignItems:"flex-end",flexShrink:0}}>
                  <span style={{fontSize:12,background:INV_STEP_STATUS[s.status]?.bg,color:INV_STEP_STATUS[s.status]?.col,padding:"3px 8px",borderRadius:8,fontWeight:600}}>{INV_STEP_STATUS[s.status]?.label}</span>
                  {s.status==="done"&&s.quality&&<span style={{fontSize:11,background:STEP_QUALITY[s.quality]?.bg,color:STEP_QUALITY[s.quality]?.col,padding:"2px 8px",borderRadius:8,fontWeight:600}}>{STEP_QUALITY[s.quality]?.star} {STEP_QUALITY[s.quality]?.label}</span>}
                  {isStepOverdue(s)&&<span style={{fontSize:12,background:"#fee2e2",color:"#b91c1c",padding:"3px 8px",borderRadius:8,fontWeight:600}}>⚠ Trễ hạn</span>}
                </div>
              </div>
              <div style={{display:"flex",gap:6,marginTop:8,flexWrap:"wrap"}}>
                {canEditStep(s)&&s.status!=="done"&&s.status!=="pending_approval"&&["pending","doing","skipped"].map(k=>{const v=INV_STEP_STATUS[k];const late=k==="skipped"&&!canSkip(idx),blocked=late||(k==="doing"&&!prevCleared(idx));return(<button key={k} disabled={blocked} title={late?"Bước đã quá hạn: người duyệt mới được bỏ qua":blocked?"Cần hoàn thành hoặc bỏ qua các bước trước đã":""} onClick={()=>setStepStatus(idx,k)} style={{padding:"3px 8px",border:"1px solid "+(s.status===k?v.col:"#e5e7eb"),borderRadius:6,background:s.status===k?v.bg:"#fff",color:s.status===k?v.col:"#9ca3af",cursor:blocked?"not-allowed":"pointer",opacity:blocked?0.45:1,fontSize:12.5,fontWeight:s.status===k?600:400}}>{v.label}</button>);})}
                {canEditStep(s)&&(s.status==="pending"||s.status==="doing")&&(prevCleared(idx)?<button onClick={()=>setStepStatus(idx,"done")} style={{padding:"3px 10px",border:"1px solid #fbbf24",borderRadius:6,background:"#fffbeb",color:"#92400e",cursor:"pointer",fontSize:12.5,fontWeight:600}}>📨 Yêu cầu hoàn thành</button>:<span style={{fontSize:11,color:"#9ca3af",alignSelf:"center",background:"#f8fafc",padding:"3px 8px",borderRadius:6}}>🔒 Chờ bước trước hoàn thành</span>)}
                {s.status==="pending_approval"&&canApproveStep(s)&&<>
                  <button onClick={()=>setStepQualityPopup({idx,quality:0,note:""})} style={{padding:"3px 10px",border:"1px solid #16a34a",borderRadius:6,background:"#f0fdf4",color:"#15803d",cursor:"pointer",fontSize:12.5,fontWeight:600}}>✅ Duyệt & đánh giá</button>
                  <button onClick={()=>rejectStepRequest(idx)} style={{padding:"3px 10px",border:"1px solid #fca5a5",borderRadius:6,background:"#fff0f0",color:"#dc2626",cursor:"pointer",fontSize:12.5}}>↩ Trả lại làm lại</button>
                </>}
                {canProposeStepExt(s)&&<button onClick={()=>openStepExtRequest(idx)} style={{padding:"3px 8px",border:"1px solid #93c5fd",borderRadius:6,background:"#eff6ff",cursor:"pointer",fontSize:12.5,color:"#1d4ed8"}}>📅 Đề xuất gia hạn</button>}
                {s.ext_proposed&&canApproveStep(s)&&<>
                  <button onClick={()=>openStepExtApprove(idx)} style={{padding:"3px 10px",border:"1px solid #16a34a",borderRadius:6,background:"#f0fdf4",color:"#15803d",cursor:"pointer",fontSize:12.5,fontWeight:600}}>✅ Duyệt gia hạn</button>
                  <button onClick={()=>openStepExtReject(idx)} style={{padding:"3px 10px",border:"1px solid #fca5a5",borderRadius:6,background:"#fff0f0",color:"#dc2626",cursor:"pointer",fontSize:12.5}}>✖ Từ chối</button>
                </>}
                {canEditStep(s)&&(s.status!=="done"||canApproveStep(s))&&<button onClick={()=>openEditStep(s,idx)} style={{padding:"3px 8px",border:"1px solid #d1d5db",borderRadius:6,background:"#f9fafb",cursor:"pointer",fontSize:12.5,marginLeft:"auto"}}>✏️ Sửa</button>}
                {canEditProject&&<button onClick={()=>insertStepAfter(idx)} style={{padding:"3px 8px",border:"1px solid #93c5fd",borderRadius:6,background:"#eff6ff",cursor:"pointer",fontSize:12.5,color:"#1d4ed8"}}>⤵ Chèn dưới</button>}
                {canEditProject&&canRemoveStep(idx)&&<button onClick={()=>deleteStep(idx)} style={{padding:"3px 8px",border:"1px solid #fca5a5",borderRadius:6,background:"#fff0f0",cursor:"pointer",fontSize:11,color:"#dc2626"}}>🗑️</button>}
              </div>
              <div style={{marginTop:8,borderTop:"1px solid #f3f4f6",paddingTop:8}}>
                <button onClick={()=>{setOpenComment(openComment===idx?null:idx);setCmtText("");setCmtFiles([]);}} style={{background:"none",border:"none",cursor:"pointer",fontSize:13,color:"#4f46e5",padding:0,display:"flex",alignItems:"center",gap:4}}>💬 Trao đổi{(s.comments||[]).length>0&&<span style={{background:"#eef2ff",color:"#4338ca",fontSize:10,padding:"1px 7px",borderRadius:10,fontWeight:600}}>{(s.comments||[]).length}</span>}{openComment===idx?" ▲":" ▼"}</button>
                {openComment===idx&&<div style={{marginTop:8}}>
                  {(s.comments||[]).length>0&&<div style={{display:"flex",flexDirection:"column",gap:6,marginBottom:8}}>{(s.comments||[]).map((c,ci)=>(<div key={ci} style={{padding:"7px 10px",background:c.by===currentUser.full_name?"#eef2ff":"#f9fafb",borderRadius:8}}><div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}><span style={{fontWeight:600,fontSize:11,color:c.by===currentUser.full_name?"#4338ca":"#374151"}}>{c.by}</span><span style={{fontSize:10,color:"#9ca3af"}}>{c.at}</span></div>{c.text&&<div style={{fontSize:12}}>{c.text}</div>}{(c.files||[]).length>0&&<div style={{display:"flex",flexWrap:"wrap",gap:4,marginTop:4}}>{(c.files||[]).map((f,fi)=><a key={fi} href={f.url} target="_blank" rel="noreferrer" style={{fontSize:10,background:"#fff",border:"1px solid #d1d5db",color:"#4338ca",padding:"2px 7px",borderRadius:6,textDecoration:"none"}}>📎 {f.name}</a>)}</div>}</div>))}</div>}
                  {cmtFiles.length>0&&<div style={{display:"flex",flexWrap:"wrap",gap:4,marginBottom:6}}>{cmtFiles.map((f,fi)=><span key={fi} style={{fontSize:10,background:"#eef2ff",color:"#4338ca",padding:"2px 7px",borderRadius:6,display:"inline-flex",alignItems:"center",gap:3}}>📎 {f.name}<button onClick={()=>setCmtFiles(p=>p.filter((_,i)=>i!==fi))} style={{background:"none",border:"none",cursor:"pointer",color:"#9ca3af",fontSize:11,padding:0}}>✕</button></span>)}</div>}
                  {!locked&&<div style={{display:"flex",gap:6}}>
                    <label style={{display:"flex",alignItems:"center",padding:"6px 9px",border:"1px solid #d1d5db",borderRadius:7,cursor:"pointer",background:"#f9fafb",fontSize:13,flexShrink:0}} title="Đính kèm file">📎<input type="file" multiple style={{display:"none"}} disabled={uploadingFiles} onChange={async e=>{const fl=Array.from(e.target.files);if(!fl.length)return;const up=await uploadFiles(fl,cmtFiles);setCmtFiles(up);e.target.value="";}}/></label>
                    <input value={cmtText} onChange={e=>setCmtText(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addStepComment(idx)} placeholder={uploadingFiles?"Đang tải file...":"Nhập trao đổi… (Enter gửi)"} style={{...inp,flex:1,fontSize:12,padding:"6px 10px"}}/>
                    <button onClick={()=>addStepComment(idx)} style={{padding:"6px 12px",background:"#4f46e5",color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontSize:12,flexShrink:0}}>Gửi</button>
                  </div>}
                </div>}
              </div>
            </div>))}
          </div>
        </div>))}
      </div>
      {/* Nút nghiệm thu tổng thể khi tất cả bước hoàn thành */}
      {pct===100&&!proj.quality_rating&&isBGD&&!locked&&(
        <div style={{margin:"0 20px 16px",padding:"14px 16px",background:"#f0fdf4",border:"1.5px solid #86efac",borderRadius:10,display:"flex",alignItems:"center",justifyContent:"space-between",gap:12}}>
          <div><div style={{fontWeight:600,fontSize:13,color:"#15803d"}}>✅ Tất cả bước đã hoàn thành!</div><div style={{fontSize:12,color:"#6b7280",marginTop:2}}>Đánh giá nghiệm thu tổng thể để lưu kết quả chất lượng dự án.</div></div>
          <button onClick={()=>{setProjQForm({rating:4,note:"",on_time:true,on_budget:true});setProjQualityModal(true);}} style={{padding:"8px 16px",background:"#059669",color:"#fff",border:"none",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:600,whiteSpace:"nowrap"}}>📋 Nghiệm thu</button>
        </div>
      )}
      {proj.quality_rating&&(
        <div style={{margin:"0 20px 16px",padding:"12px 16px",background:"#fffbeb",border:"1px solid #fde68a",borderRadius:10}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
            <div>
              <div style={{fontWeight:600,fontSize:13,color:"#92400e",marginBottom:4}}>📋 Nghiệm thu tổng thể</div>
              <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:4}}>
                <span style={{fontSize:14,color:"#f59e0b"}}>{"★".repeat(proj.quality_rating)}{"☆".repeat(5-proj.quality_rating)}</span>
                <span style={{fontWeight:600,color:"#92400e"}}>{PROJ_QUALITY_LABELS[proj.quality_rating]}</span>
                {proj.quality_on_time!==null&&<span style={{fontSize:11,background:proj.quality_on_time?"#dcfce7":"#fee2e2",color:proj.quality_on_time?"#15803d":"#b91c1c",padding:"1px 8px",borderRadius:8}}>{proj.quality_on_time?"✓ Đúng tiến độ":"✗ Trễ tiến độ"}</span>}
                {proj.quality_on_budget!==null&&<span style={{fontSize:11,background:proj.quality_on_budget?"#dcfce7":"#fee2e2",color:proj.quality_on_budget?"#15803d":"#b91c1c",padding:"1px 8px",borderRadius:8}}>{proj.quality_on_budget?"✓ Trong ngân sách":"✗ Vượt ngân sách"}</span>}
              </div>
              {proj.quality_note&&<div style={{fontSize:12,color:"#475569",fontStyle:"italic"}}>{proj.quality_note}</div>}
              <div style={{fontSize:11,color:"#9ca3af",marginTop:4}}>Đánh giá bởi {proj.quality_rated_by} · {proj.quality_rated_at}</div>
            </div>
            {isBGD&&!locked&&<button onClick={()=>{setProjQForm({rating:proj.quality_rating,note:proj.quality_note||"",on_time:proj.quality_on_time!==false,on_budget:proj.quality_on_budget!==false});setProjQualityModal(true);}} style={{padding:"4px 10px",border:"1px solid #fde68a",borderRadius:6,background:"#fffbeb",cursor:"pointer",fontSize:12,color:"#92400e",flexShrink:0}}>✏️ Sửa</button>}
          </div>
        </div>
      )}
      {(canManageProject||canDeleteProject)&&<div style={{padding:"12px 20px",borderTop:"1px solid #e5e7eb",display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap",position:"sticky",bottom:0,background:"#fff"}}>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          {canEditProject&&<button onClick={onEdit} style={{padding:"8px 16px",border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:13}}>✏️ Sửa dự án</button>}
          {canManageProject&&(locked
            ?<button onClick={()=>onUpdateProject(proj,{locked:false})} style={{padding:"8px 16px",border:"1px solid #16a34a",borderRadius:8,background:"#f0fdf4",color:"#15803d",cursor:"pointer",fontSize:13,fontWeight:600}}>🔓 Khôi phục dự án</button>
            :<button onClick={async ()=>{if(!isBGD&&hasOverdueStep(steps,"end",today)){showToast&&showToast("Còn bước quá hạn: chỉ Ban Giám đốc được kết thúc","error");return;}if(await askConfirm("Kết thúc dự án? Toàn bộ sẽ bị khóa cho tới khi Khôi phục."))onUpdateProject(proj,{locked:true});}} style={{padding:"8px 16px",border:"1px solid #4f46e5",borderRadius:8,background:"#eef2ff",color:"#4338ca",cursor:"pointer",fontSize:13,fontWeight:600}}>🔒 Kết thúc dự án</button>)}
        </div>
        {canDeleteProject?<button onClick={onDelete} style={{padding:"8px 16px",border:"1px solid #fca5a5",borderRadius:8,background:"#fff0f0",cursor:"pointer",fontSize:13,color:"#dc2626"}}>🗑️ Xóa dự án</button>:<span/>}
      </div>}
    </div>
    {/* ── Popup đánh giá chất lượng bước ── */}
    {stepQualityPopup&&(<div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:80,padding:16}}>
      <div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:380,boxShadow:"0 12px 40px rgba(0,0,0,0.2)"}}>
        <div style={{padding:"16px 20px",borderBottom:"1px solid #e5e7eb"}}><div style={{fontWeight:600,fontSize:15}}>✅ Duyệt hoàn thành bước</div><div style={{fontSize:12,color:"#6b7280",marginTop:2}}>{steps[stepQualityPopup.idx]?.content}</div></div>
        <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:14}}>
          <div>
            <div style={{fontSize:12,color:"#6b7280",marginBottom:8,fontWeight:500}}>Chất lượng kết quả đầu ra</div>
            <div style={{display:"flex",gap:8}}>
              {Object.entries(STEP_QUALITY).map(([k,v])=><button key={k} onClick={()=>setStepQualityPopup(p=>({...p,quality:Number(k)}))} style={{flex:1,padding:"10px 6px",border:"2px solid "+(stepQualityPopup.quality===Number(k)?v.col:"#e5e7eb"),borderRadius:10,background:stepQualityPopup.quality===Number(k)?v.bg:"#fff",cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",gap:3}}>
                <span style={{fontSize:18,color:v.col}}>{v.star}</span>
                <span style={{fontSize:12,fontWeight:600,color:v.col}}>{v.label}</span>
              </button>)}
            </div>
          </div>
          <div>
            <label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Nhận xét {stepQualityPopup.quality===1?"(bắt buộc khi chấm Trung bình)":"(không bắt buộc)"}</label>
            <input value={stepQualityPopup.note} onChange={e=>setStepQualityPopup(p=>({...p,note:e.target.value}))} placeholder="VD: Hồ sơ đầy đủ, đúng mẫu..." style={{width:"100%",padding:"8px 10px",border:"1px solid #d1d5db",borderRadius:8,fontSize:13,boxSizing:"border-box"}}/>
          </div>
        </div>
        <div style={{padding:"0 20px 18px",display:"flex",gap:10}}>
          <button onClick={()=>setStepQualityPopup(null)} style={{flex:1,padding:"9px",border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:13}}>Hủy</button>
          <button onClick={()=>confirmStepDone(stepQualityPopup.idx)} style={{flex:2,padding:"9px",background:"#059669",color:"#fff",border:"none",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:600}}>Xác nhận hoàn thành</button>
        </div>
      </div>
    </div>)}
    {/* ── Modal nghiệm thu tổng thể dự án ── */}
    {projQualityModal&&(<div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:80,padding:16}}>
      <div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:440,boxShadow:"0 12px 40px rgba(0,0,0,0.2)"}}>
        <div style={{padding:"16px 20px",borderBottom:"1px solid #e5e7eb"}}><div style={{fontWeight:600,fontSize:15}}>📋 Nghiệm thu tổng thể dự án</div><div style={{fontSize:12,color:"#6b7280",marginTop:2}}>{proj.name}</div></div>
        <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:14}}>
          <div>
            <div style={{fontSize:12,color:"#6b7280",marginBottom:8,fontWeight:500}}>Chất lượng tổng thể (1-5 sao)</div>
            <div style={{display:"flex",gap:6,justifyContent:"center"}}>
              {[1,2,3,4,5].map(n=><button key={n} onClick={()=>setProjQForm(f=>({...f,rating:n}))} style={{fontSize:28,background:"none",border:"none",cursor:"pointer",color:projQForm.rating>=n?"#f59e0b":"#d1d5db",padding:"2px 4px"}}>{projQForm.rating>=n?"★":"☆"}</button>)}
            </div>
            {projQForm.rating>0&&<div style={{textAlign:"center",fontSize:13,fontWeight:600,color:"#92400e",marginTop:4}}>{PROJ_QUALITY_LABELS[projQForm.rating]}</div>}
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
            <button onClick={()=>setProjQForm(f=>({...f,on_time:!f.on_time}))} style={{padding:"10px",border:"2px solid "+(projQForm.on_time?"#16a34a":"#e5e7eb"),borderRadius:10,background:projQForm.on_time?"#f0fdf4":"#fff",cursor:"pointer",textAlign:"center"}}>
              <div style={{fontSize:18}}>{projQForm.on_time?"✅":"⬜"}</div>
              <div style={{fontSize:12,fontWeight:500,color:projQForm.on_time?"#15803d":"#6b7280",marginTop:2}}>Đúng tiến độ</div>
            </button>
            <button onClick={()=>setProjQForm(f=>({...f,on_budget:!f.on_budget}))} style={{padding:"10px",border:"2px solid "+(projQForm.on_budget?"#16a34a":"#e5e7eb"),borderRadius:10,background:projQForm.on_budget?"#f0fdf4":"#fff",cursor:"pointer",textAlign:"center"}}>
              <div style={{fontSize:18}}>{projQForm.on_budget?"✅":"⬜"}</div>
              <div style={{fontSize:12,fontWeight:500,color:projQForm.on_budget?"#15803d":"#6b7280",marginTop:2}}>Trong ngân sách</div>
            </button>
          </div>
          <div>
            <label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Nhận xét / kết luận nghiệm thu</label>
            <textarea value={projQForm.note} onChange={e=>setProjQForm(f=>({...f,note:e.target.value}))} rows={3} placeholder="VD: Dự án hoàn thành đúng hạn, chất lượng tốt, hồ sơ đầy đủ..." style={{width:"100%",padding:"8px 10px",border:"1px solid #d1d5db",borderRadius:8,fontSize:13,resize:"vertical",boxSizing:"border-box"}}/>
          </div>
        </div>
        <div style={{padding:"0 20px 18px",display:"flex",gap:10}}>
          <button onClick={()=>setProjQualityModal(false)} style={{flex:1,padding:"9px",border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:13}}>Hủy</button>
          <button disabled={projQForm.rating===0} onClick={async()=>{const upd={quality_rating:projQForm.rating,quality_note:projQForm.note,quality_on_time:projQForm.on_time,quality_on_budget:projQForm.on_budget,quality_rated_by:currentUser.full_name,quality_rated_at:new Date().toISOString().split("T")[0]};await onSaveQuality(proj.id,upd);setProjQualityModal(false);}} style={{flex:2,padding:"9px",background:projQForm.rating===0?"#d1d5db":"#059669",color:"#fff",border:"none",borderRadius:8,cursor:projQForm.rating===0?"not-allowed":"pointer",fontSize:13,fontWeight:600}}>Lưu nghiệm thu</button>
        </div>
      </div>
    </div>)}
    {/* ── Đề xuất gia hạn 1 bước ── */}
    {stepExtRequestModal!==null&&(<div onClick={()=>setStepExtRequestModal(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:80,padding:16}}>
      <div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:420,boxShadow:"0 12px 40px rgba(0,0,0,0.2)"}}>
        <div style={{padding:"16px 20px",borderBottom:"1px solid #e5e7eb"}}><div style={{fontWeight:600,fontSize:15}}>📅 Đề xuất gia hạn bước</div><div style={{fontSize:12,color:"#6b7280",marginTop:2}}>{steps[stepExtRequestModal]?.content}</div></div>
        <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:14}}>
          <div style={{padding:"10px 14px",background:"#eff6ff",border:"1px solid #bfdbfe",borderRadius:8,fontSize:12,color:"#1d4ed8"}}>Ngày kết thúc hiện tại: <b>{steps[stepExtRequestModal]?.end}</b></div>
          <div><label style={{fontSize:12,color:"#374151",fontWeight:600,display:"block",marginBottom:6}}>Đề xuất gia hạn đến ngày *</label><ViDate min={steps[stepExtRequestModal]?.end} value={stepExtDate} onChange={e=>setStepExtDate(e.target.value)} style={inp}/></div>
          <div><label style={{fontSize:12,color:"#374151",fontWeight:600,display:"block",marginBottom:6}}>Lý do xin gia hạn *</label><textarea value={stepExtReason} onChange={e=>setStepExtReason(e.target.value)} placeholder="Nêu rõ lý do... (ít nhất 5 ký tự)" rows={3} style={{...inp,resize:"vertical"}}/></div>
        </div>
        <div style={{padding:"0 20px 18px",display:"flex",gap:10}}>
          <button onClick={()=>setStepExtRequestModal(null)} style={{flex:1,padding:"9px",border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:13}}>Hủy</button>
          <button onClick={submitStepExtRequest} style={{flex:2,padding:"9px",background:"#4f46e5",color:"#fff",border:"none",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:600}}>Gửi đề xuất</button>
        </div>
      </div>
    </div>)}
    {/* ── Duyệt/Từ chối gia hạn 1 bước ── */}
    {stepExtDecideModal&&(<div onClick={()=>setStepExtDecideModal(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:80,padding:16}}>
      <div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:420,boxShadow:"0 12px 40px rgba(0,0,0,0.2)"}}>
        <div style={{padding:"16px 20px",borderBottom:"1px solid #e5e7eb"}}><div style={{fontWeight:600,fontSize:15}}>{stepExtDecideModal.mode==="approve"?"✅ Duyệt gia hạn bước":"✖ Từ chối gia hạn bước"}</div><div style={{fontSize:12,color:"#6b7280",marginTop:2}}>{steps[stepExtDecideModal.idx]?.content}</div></div>
        <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:14}}>
          <div style={{padding:"10px 14px",background:"#f8fafc",borderRadius:8,fontSize:12,color:"#374151"}}>
            <div style={{marginBottom:4}}><b>{steps[stepExtDecideModal.idx]?.ext_requested_by}</b> đề xuất gia hạn đến <b>{steps[stepExtDecideModal.idx]?.ext_proposed}</b> (hiện tại: {steps[stepExtDecideModal.idx]?.end})</div>
            {steps[stepExtDecideModal.idx]?.ext_reason&&<div style={{fontStyle:"italic",color:"#6b7280"}}>"{steps[stepExtDecideModal.idx]?.ext_reason}"</div>}
          </div>
          {stepExtDecideModal.mode==="approve"?(<>
            <div><label style={{fontSize:12,color:"#374151",fontWeight:600,display:"block",marginBottom:6}}>Duyệt đến ngày *</label><ViDate max={steps[stepExtDecideModal.idx]?.ext_proposed} value={stepExtDecideDate} onChange={e=>setStepExtDecideDate(e.target.value)} style={inp}/><div style={{fontSize:11,color:"#9ca3af",marginTop:4}}>Chỉ được duyệt đúng ngày đề xuất hoặc ngắn hơn.</div></div>
            <div><label style={{fontSize:12,color:"#374151",fontWeight:600,display:"block",marginBottom:6}}>Lý do {stepExtDecideDate!==steps[stepExtDecideModal.idx]?.ext_proposed?<span style={{color:"#dc2626"}}>* (bắt buộc vì ngắn hơn đề xuất)</span>:"(không bắt buộc)"}</label><input value={stepExtDecideNote} onChange={e=>setStepExtDecideNote(e.target.value)} placeholder="Vì sao rút ngắn so với đề xuất..." style={inp}/></div>
          </>):(
            <div><label style={{fontSize:12,color:"#374151",fontWeight:600,display:"block",marginBottom:6}}>Lý do từ chối *</label><textarea value={stepExtDecideNote} onChange={e=>setStepExtDecideNote(e.target.value)} placeholder="Nêu rõ lý do từ chối... (ít nhất 5 ký tự)" rows={3} style={{...inp,resize:"vertical"}}/></div>
          )}
        </div>
        <div style={{padding:"0 20px 18px",display:"flex",gap:10}}>
          <button onClick={()=>setStepExtDecideModal(null)} style={{flex:1,padding:"9px",border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:13}}>Hủy</button>
          <button onClick={confirmStepExtDecision} style={{flex:2,padding:"9px",background:stepExtDecideModal.mode==="approve"?"#16a34a":"#dc2626",color:"#fff",border:"none",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:600}}>{stepExtDecideModal.mode==="approve"?"Xác nhận duyệt":"Xác nhận từ chối"}</button>
        </div>
      </div>
    </div>)}
    {editStep!==null&&stepDraft&&(<div onClick={()=>setEditStep(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:70,padding:"12px 8px",overflowY:"auto"}}>
      <div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:480,maxHeight:"85vh",overflowY:"auto",boxShadow:"0 12px 40px rgba(0,0,0,0.25)"}}>
        <div style={{padding:"14px 18px",borderBottom:"1px solid #e5e7eb",display:"flex",justifyContent:"space-between",alignItems:"center"}}><span style={{fontWeight:600,fontSize:14}}>Sửa bước {stepDraft.id}</span><button onClick={()=>setEditStep(null)} style={{background:"none",border:"none",cursor:"pointer",fontSize:18,color:"#9ca3af"}}>✕</button></div>
        <div style={{padding:18,display:"flex",flexDirection:"column",gap:10}}>
          <div><label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>Giai đoạn</label><input value={stepDraft.phase||""} onChange={e=>setStepDraft(d=>({...d,phase:e.target.value}))} style={inp}/></div>
          <div><label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>Nội dung công việc</label><textarea value={stepDraft.content||""} onChange={e=>setStepDraft(d=>({...d,content:e.target.value}))} rows={2} style={{...inp,resize:"vertical"}}/></div>
          {isTop(currentUser)||(stepDraft.lead_eid!==myEid&&steps[editStep]?.lead_eid!==myEid)?<StepKpiFields items={catalog} dept={getEmp(stepDraft.lead_eid)?.dept||proj.dept} draft={stepDraft} patch={pt=>setStepDraft(d=>({...d,...pt}))} inp={inp}/>:<div style={{fontSize:12,color:"#92400e"}}>📚 Sản phẩm KPI: {stepDraft.catalog_code||"chưa gắn"}{Number(stepDraft.qty)>1?` × ${stepDraft.qty}`:""} (cấp trên mới được gắn/đổi cho bước bạn chủ trì)</div>}
          <div><label style={{fontSize:11,color:"#92400e",display:"block",marginBottom:3}}>📌 Điều kiện áp dụng</label><textarea value={stepDraft.condition||""} onChange={e=>setStepDraft(d=>({...d,condition:e.target.value}))} rows={2} style={{...inp,resize:"vertical"}}/></div>
          <div><label style={{fontSize:11,color:"#0369a1",display:"block",marginBottom:3}}>📄 Sản phẩm/hồ sơ đầu ra</label><textarea value={stepDraft.output||""} onChange={e=>setStepDraft(d=>({...d,output:e.target.value}))} rows={2} style={{...inp,resize:"vertical"}}/></div>
          <div><label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>🤝 Phối hợp (đơn vị, gõ tự do)</label><input value={stepDraft.collab||""} onChange={e=>setStepDraft(d=>({...d,collab:e.target.value}))} style={inp}/></div>
          <div><label style={{fontSize:11,color:"#7c3aed",display:"block",marginBottom:3}}>✍️ Cấp phê duyệt/ký</label><input value={stepDraft.approver||""} onChange={e=>setStepDraft(d=>({...d,approver:e.target.value}))} style={inp}/></div>
          <div><label style={{fontSize:11,color:"#b91c1c",display:"block",marginBottom:3}}>⚠️ Ghi chú kiểm soát</label><textarea value={stepDraft.ctrl||""} onChange={e=>setStepDraft(d=>({...d,ctrl:e.target.value}))} rows={2} style={{...inp,resize:"vertical"}}/></div>
          <div><label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>Chủ trì / Đơn vị thực hiện (gõ tự do)</label><input value={stepDraft.lead||""} onChange={e=>setStepDraft(d=>({...d,lead:e.target.value}))} placeholder="VD: Chủ đầu tư, STC..." style={inp}/></div>
          <div><label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>👤 Người chủ trì (chọn nhân viên)</label><select disabled={stepLocked(steps[editStep])} value={stepDraft.lead_eid||""} onChange={e=>setStepDraft(d=>({...d,lead_eid:e.target.value}))} style={inp}><option value="">— Không gán —</option>{(employees||[]).map(e=><option key={e.id} value={e.id}>{e.name} ({e.dept})</option>)}</select></div>
          <div><label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>🤝 Thành viên phối hợp (chọn nhiều)</label><div style={{display:"flex",flexWrap:"wrap",gap:6,maxHeight:110,overflowY:"auto",padding:"4px 0"}}>{(employees||[]).map(e=>{const sel=(stepDraft.collab_eids||[]).includes(e.id);const isLead=stepDraft.lead_eid===e.id;return(<button key={e.id} disabled={isLead} onClick={()=>{const c=stepDraft.collab_eids||[];const nc=sel?c.filter(x=>x!==e.id):[...c,e.id];setStepDraft(d=>({...d,collab_eids:nc}));}} style={{padding:"4px 10px",border:"1.5px solid "+(sel?"#16a34a":"#e5e7eb"),borderRadius:20,background:sel?"#dcfce7":"#fff",color:sel?"#15803d":"#6b7280",cursor:isLead?"default":"pointer",fontSize:11,fontWeight:sel?600:400,opacity:isLead?0.4:1}}>{sel&&"✓ "}{e.name}{isLead&&" (chủ trì)"}</button>);})}</div></div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
            <div><label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>Bắt đầu</label><ViDate value={stepDraft.start||""} onChange={e=>setStepDraft(d=>({...d,start:e.target.value}))} style={inp}/></div>
            <div><label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>Kết thúc</label>{stepLocked(steps[editStep])?<div style={{fontSize:13}}><b>{fmtDate(steps[editStep].end)}</b><div style={{fontSize:11.5,color:"#92400e",marginTop:2}}>🔒 Bước do bạn chủ trì: dùng "📅 Đề xuất gia hạn" để đổi ngày.</div></div>:<ViDate value={stepDraft.end||""} onChange={e=>setStepDraft(d=>({...d,end:e.target.value}))} style={inp}/>}</div>
          </div>
          <div><label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>Ghi chú</label><input value={stepDraft.note||""} onChange={e=>setStepDraft(d=>({...d,note:e.target.value}))} style={inp}/></div>
          <div><label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>📎 Văn bản đính kèm</label>
            <label style={{display:"flex",alignItems:"center",gap:8,padding:"8px 12px",border:"1.5px dashed #d1d5db",borderRadius:8,cursor:"pointer",background:"#f9fafb",fontSize:12,color:"#6b7280"}}><span>🗂️</span><span>{uploadingFiles?"Đang upload...":"Chọn văn bản…"}</span><input type="file" multiple style={{display:"none"}} disabled={uploadingFiles} onChange={async e=>{const files=Array.from(e.target.files);if(!files.length)return;const up=await uploadFiles(files,stepDraft.attachments||[]);setStepDraft(d=>({...d,attachments:up}));e.target.value="";}}/></label>
            {(stepDraft.attachments||[]).length>0&&<div style={{display:"flex",flexWrap:"wrap",gap:4,marginTop:6}}>{(stepDraft.attachments||[]).map((f,fi)=><span key={fi} style={{fontSize:11,background:"#eef2ff",color:"#4338ca",padding:"2px 8px",borderRadius:6,display:"inline-flex",alignItems:"center",gap:4}}>📎 {f.name}<button onClick={()=>setStepDraft(d=>({...d,attachments:d.attachments.filter((_,i)=>i!==fi)}))} style={{background:"none",border:"none",cursor:"pointer",color:"#9ca3af",fontSize:12,padding:0}}>✕</button></span>)}</div>}
          </div>
        </div>
        <div style={{padding:"0 18px 18px",display:"flex",gap:10,justifyContent:"flex-end"}}><button onClick={()=>setEditStep(null)} style={{padding:"8px 16px",border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:13}}>Hủy</button><button onClick={saveStep} style={{padding:"8px 16px",background:"#059669",color:"#fff",border:"none",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:600}}>Lưu bước</button></div>
      </div>
    </div>)}
  </div>);
}

// ───── COMPONENT CHÍNH: Tab Đầu tư ─────
export default function Investment({ catalog, holidays, currentUser, employees, users, getEmp, isMobile, inp, uploadFiles, uploadingFiles, showToast, headerSlot, onScoringChange, openProjectId, onProjectOpened }) {
  const [projects,setProjects]=useState([]);
  const [projForm,setProjForm]=useState(null);
  const [projDetail,setProjDetail]=useState(null);
  const [showReport,setShowReport]=useState(false);
  const [expenseTab,setExpenseTab]=useState("operating"); // "operating" (Chi Hoạt Động) | "procurement" (Chi Mua Sắm)
  const [statusFilter,setStatusFilter]=useState(null);
  const [dateFrom,setDateFrom]=useState(""); const [dateTo,setDateTo]=useState("");
  const [saving,setSaving]=useState(false);
  const [loading,setLoading]=useState(true);
  const [page,setPage]=useState(1);
  const PAGE_SIZE=20;

  const userDept=useMemo(()=>!currentUser||!employees?null:employees.find(e=>e.id===currentUser.employee_id)?.dept||null,[currentUser,employees]);
  const leaders=useMemo(()=>(users||[]).filter(u=>u.role==="director"||u.role==="admin"),[users]);
  const canSeeAll=["admin","director"].includes(currentUser?.role);
  const canManageInvest=["admin","director","manager_hcth","manager","deputy_manager"].includes(currentUser?.role);
  const isBGD=["admin","director"].includes(currentUser?.role); // Ban Giám đốc
  const myEid=currentUser?.employee_id;
  const isProjLead=p=>myEid&&myEid===p.lead_eid; // Phụ trách chính dự án
  // Nhân viên chỉ được xem dự án mình có tham gia: phụ trách chính / lãnh đạo / thành viên / chủ trì hoặc phối hợp một bước
  const isInvolved=p=>{if(!myEid)return false;if(p.lead_eid===myEid||(p.leader_id&&p.leader_id===currentUser?.id))return true;if(parseJSON(p.member_eids,[]).includes(myEid))return true;return parseJSON(p.steps,[]).some(s=>s.lead_eid===myEid||parseJSON(s.collab_eids,[]).includes(myEid));};
  // Người tham gia dự án (theo employee id): PT chính + thành viên + chủ trì/phối hợp các bước
  const partOfProj=p=>{const set=new Set(parseJSON(p.member_eids,[]));if(p.lead_eid)set.add(p.lead_eid);parseJSON(p.steps,[]).forEach(s=>{if(s.lead_eid)set.add(s.lead_eid);parseJSON(s.collab_eids,[]).forEach(c=>set.add(c));});return[...set];};
  // Lọc theo quyền: admin/BGĐ tất cả; trưởng/phó phòng (& TP.HCTH) xem dự án của phòng mình HOẶC có nhân viên phòng mình tham gia HOẶC mình tham gia; nhân viên chỉ dự án mình tham gia
  const visibleProjects=useMemo(()=>{
    if(canSeeAll)return projects;
    if(["manager","deputy_manager","manager_hcth"].includes(currentUser?.role))return projects.filter(p=>isInvolved(p)||p.dept===userDept||partOfProj(p).some(eid=>getEmp(eid)?.dept===userDept));
    return projects.filter(isInvolved);
  },[projects,canSeeAll,currentUser,userDept,myEid,getEmp]);
  // Dự án thuộc tab đang xem (dự án chưa gán loại chi mặc định coi là Chi Hoạt Động)
  const baseProjects=useMemo(()=>visibleProjects.filter(p=>(p.expense_type||"operating")===expenseTab),[visibleProjects,expenseTab]);
  const invStats=useMemo(()=>({budget:baseProjects.reduce((s,p)=>s+(Number(p.total_budget)||0),0),spent:baseProjects.reduce((s,p)=>s+(Number(p.spent)||0),0)}),[baseProjects]);
  const projStatus=(p)=>{const steps=parseJSON(p.steps,[]);if(steps.length===0)return"pending";const done=steps.filter(s=>s.status==="done").length;if(countOverdueSteps(steps)>0)return"overdue";if(done===steps.length)return"done";return"doing";};
  const statusCounts=useMemo(()=>{let done=0,doing=0,overdue=0;baseProjects.forEach(p=>{const st=projStatus(p);if(st==="done")done++;else if(st==="overdue")overdue++;else doing++;});return{done,doing,overdue};},[baseProjects]);
  const filteredProjects=useMemo(()=>baseProjects.filter(p=>{if(statusFilter&&projStatus(p)!==statusFilter)return false;if(dateFrom&&(!p.deadline||p.deadline<dateFrom))return false;if(dateTo&&(!p.deadline||p.deadline>dateTo))return false;return true;}),[baseProjects,statusFilter,dateFrom,dateTo]);
  useEffect(()=>{setPage(1);},[expenseTab,statusFilter,dateFrom,dateTo]);
  const totalPages=Math.max(1,Math.ceil(filteredProjects.length/PAGE_SIZE));
  const pagedProjects=useMemo(()=>filteredProjects.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE),[filteredProjects,page]);
  const reportRows=useMemo(()=>baseProjects.map(p=>{const steps=parseJSON(p.steps,[]);const done=steps.filter(s=>s.status==="done").length;const doing=steps.filter(s=>s.status==="doing").length;const pct=steps.length?Math.round(done/steps.length*100):0;const overdue=countOverdueSteps(steps);const budget=Number(p.total_budget)||0;const spent=Number(p.spent)||0;const ld=(users||[]).find(u=>u.id===p.leader_id);const members=parseJSON(p.member_eids,[]).length;const ratedSteps=steps.filter(s=>s.status==="done"&&s.quality);const avgStepQ=ratedSteps.length?Math.round(ratedSteps.reduce((a,s)=>a+s.quality,0)/ratedSteps.length*10)/10:null;return{id:p.id,name:p.name,dept:p.dept,fund:p.fund_source,leader:ld?ld.full_name:"—",lead:getEmp(p.lead_eid)?.name||"—",members,total:steps.length,done,doing,pct,overdue,budget,spent,remain:budget-spent,avgStepQ,projQ:p.quality_rating||null,on_time:p.quality_on_time,on_budget:p.quality_on_budget};}),[baseProjects,users]);
  const reportChart=useMemo(()=>reportRows.map(r=>({name:r.name.length>14?r.name.slice(0,14)+"…":r.name,"Tiến độ":r.pct,"Trễ hạn":r.overdue})),[reportRows]);
  const statusPie=useMemo(()=>{let pending=0,doing=0,done=0,skipped=0;baseProjects.forEach(p=>parseJSON(p.steps,[]).forEach(s=>{if(s.status==="done")done++;else if(s.status==="doing")doing++;else if(s.status==="skipped")skipped++;else pending++;}));return[{name:"Hoàn thành",value:done,fill:"#16a34a"},{name:"Đang làm",value:doing,fill:"#3b82f6"},{name:"Chưa làm",value:pending,fill:"#94a3b8"},{name:"Bỏ qua",value:skipped,fill:"#d1d5db"}].filter(x=>x.value>0);},[baseProjects]);
  const exportReportCSV=()=>{const head=["Tên dự án","Nguồn vốn","Lãnh đạo PT","Phụ trách chính","Số thành viên","Tổng bước","Hoàn thành","Tiến độ %","Bước trễ","Tổng mức (đ)","Đã chi (đ)","Còn lại (đ)"];const rows=reportRows.map(r=>[r.name,r.fund,r.leader,r.lead,r.members,r.total,r.done,r.pct,r.overdue,r.budget,r.spent,r.remain]);const csv="\uFEFF"+[head,...rows].map(row=>row.map(c=>`"${String(c).replace(/"/g,'""')}"`).join(",")).join("\n");const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`BaoCao_NhiemVuNganSach_${todayStr}.csv`;a.click();URL.revokeObjectURL(url);};
  const exportReportPDF=()=>{const w=window.open("","_blank");if(!w)return;const rowsHtml=reportRows.map(r=>`<tr><td>${r.name}</td><td>${r.fund}</td><td>${r.leader}</td><td>${r.lead}</td><td style="text-align:center">${r.members}</td><td style="text-align:center">${r.done}/${r.total} (${r.pct}%)</td><td style="text-align:center;color:${r.overdue>0?"#b91c1c":"#333"}">${r.overdue}</td><td style="text-align:right">${fmtMoney(r.budget)}</td><td style="text-align:right">${fmtMoney(r.spent)}</td><td style="text-align:right">${fmtMoney(r.remain)}</td></tr>`).join("");w.document.write(`<html><head><meta charset="utf-8"><title>Báo cáo Nhiệm vụ ngân sách</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#1e293b}h1{font-size:18px;text-align:center;color:#1e3a8a}h2{font-size:13px;text-align:center;color:#64748b;font-weight:400;margin-top:-8px}table{width:100%;border-collapse:collapse;margin-top:16px;font-size:11px}th,td{border:1px solid #cbd5e1;padding:6px 8px}th{background:#1d4ed8;color:#fff;font-size:11px}tr:nth-child(even){background:#f8fafc}.sum{margin-top:16px;font-size:12px}</style></head><body><h1>BÁO CÁO TIẾN ĐỘ NHIỆM VỤ NGÂN SÁCH</h1><h2>Trung tâm Giám sát, Điều hành Đô thị thông minh tỉnh Đắk Lắk · Ngày ${new Date().toLocaleDateString("vi-VN")}</h2><div class="sum">Tổng số dự án: <b>${reportRows.length}</b> · Tổng mức đầu tư: <b>${fmtMoney(invStats.budget)}</b> · Đã chi: <b>${fmtMoney(invStats.spent)}</b> · Còn lại: <b>${fmtMoney(invStats.budget-invStats.spent)}</b></div><table><thead><tr><th>Tên dự án</th><th>Nguồn vốn</th><th>Lãnh đạo PT</th><th>Phụ trách chính</th><th>TV</th><th>Tiến độ</th><th>Trễ</th><th>Tổng mức</th><th>Đã chi</th><th>Còn lại</th></tr></thead><tbody>${rowsHtml}</tbody></table></body></html>`);w.document.close();setTimeout(()=>w.print(),400);};

  useEffect(()=>{(async()=>{setLoading(true);try{const{data}=await supabase.from("projects").select("*").order("created",{ascending:false});setProjects(data||[]);}catch{showToast&&showToast("Lỗi tải dự án","error");}setLoading(false);})();},[]);

  // Cho phép mở thẳng 1 dự án cụ thể từ nơi khác (VD: màn "Việc chờ tôi xử lý")
  useEffect(()=>{
    if(!openProjectId||!projects.length)return;
    const p=projects.find(x=>x.id===openProjectId);
    if(p){setExpenseTab(p.expense_type||"operating");setProjDetail(p);}
    onProjectOpened&&onProjectOpened();
  },[openProjectId,projects]);

  const openCreate=()=>setProjForm({name:"",dept:userDept||DEPTS[0],expense_type:expenseTab,leader_id:"",fund_source:FUND_SOURCES[0],total_budget:0,spent:0,lead_eid:"",member_eids:"[]",deadline:"",note:"",steps:JSON.stringify(INV_TEMPLATES.dautu.steps.map((s,i)=>({...s,id:i+1,status:"pending",start:"",end:"",note:"",attachments:[],lead_eid:"",collab_eids:[]})))});

  const saveProject=async()=>{if(!projForm.name||!projForm.dept){showToast&&showToast("Nhập tên dự án và phòng ban","error");return;}setSaving(true);const f=projForm;if(f.id){const upd={name:f.name,dept:f.dept,expense_type:f.expense_type||"operating",leader_id:f.leader_id||"",fund_source:f.fund_source,total_budget:Number(f.total_budget)||0,spent:Number(f.spent)||0,lead_eid:f.lead_eid,catalog_code:f.catalog_code||null,member_eids:f.member_eids,deadline:f.deadline,note:f.note,steps:f.steps};
    if((projects||[]).find(x=>x.id===f.id)?.steps===f.steps)delete upd.steps; // không đụng các bước thì không ghi đè (người khác có thể vừa cập nhật)
    // Nhật ký ngân sách: số tiền là dữ liệu nhạy cảm, mỗi lần sửa phải có vết ai/lúc nào/từ bao nhiêu thành bao nhiêu
    const old=projects.find(x=>x.id===f.id);
    if(old){const log=parseJSON(old.budget_log,[]);const at=new Date().toLocaleString("vi-VN");
      if((Number(old.total_budget)||0)!==upd.total_budget)log.push({field:"Tổng mức đầu tư",from:Number(old.total_budget)||0,to:upd.total_budget,by:currentUser.full_name,at});
      if((Number(old.spent)||0)!==upd.spent)log.push({field:"Đã chi",from:Number(old.spent)||0,to:upd.spent,by:currentUser.full_name,at});
      if(log.length>parseJSON(old.budget_log,[]).length)upd.budget_log=JSON.stringify(log);
    }
    const{error}=await writeTolerant(r=>supabase.from("projects").update(r).eq("id",f.id),upd);if(!error){setProjects(p=>p.map(x=>x.id===f.id?{...x,...upd}:x));showToast&&showToast("Đã cập nhật dự án");setProjForm(null);onScoringChange?.();}else showToast&&showToast("Lỗi: "+(error.message||""),"error");}else{const proj={id:`pj${Date.now()}`,name:f.name,dept:f.dept,expense_type:f.expense_type||"operating",leader_id:f.leader_id||"",fund_source:f.fund_source,total_budget:Number(f.total_budget)||0,spent:Number(f.spent)||0,lead_eid:f.lead_eid,catalog_code:f.catalog_code||null,member_eids:f.member_eids,deadline:f.deadline,note:f.note,steps:f.steps,created:todayStr,created_by:currentUser.full_name,created_by_id:currentUser.id};const{error}=await writeTolerant(r=>supabase.from("projects").insert(r),proj);if(!error){setProjects(p=>[proj,...p]);showToast&&showToast("Đã tạo dự án");setProjForm(null);onScoringChange?.();}else showToast&&showToast("Lỗi: "+(error.message||""),"error");}setSaving(false);};
  const deleteProject=async id=>{if(!await askConfirm("Xóa vĩnh viễn dự án này?"))return;setSaving(true);const{error}=await supabase.from("projects").delete().eq("id",id);if(error){setSaving(false);showToast&&showToast("Chưa xóa được: "+(error.message||""),"error");return;}setProjects(p=>p.filter(x=>x.id!==id));setProjDetail(null);setSaving(false);showToast&&showToast("Đã xóa dự án");onScoringChange?.();};
  const updateProjectSteps=async(proj,newSteps)=>{const{error,conflict,steps:stepsStr}=await saveSteps(supabase,"projects",proj,newSteps);if(conflict){setProjects(p=>p.map(x=>x.id===proj.id?{...x,steps:stepsStr}:x));setProjDetail(null);showToast&&showToast("Có người vừa sửa cùng bước này — đã nạp bản mới nhất, hãy mở lại và thao tác lại","error");return false;}if(!error){setProjects(p=>p.map(x=>x.id===proj.id?{...x,steps:stepsStr}:x));setProjDetail(d=>d&&d.id===proj.id?{...d,steps:stepsStr}:d);onScoringChange?.();}else showToast&&showToast("Chưa lưu được bước: "+(error.message||""),"error");return !error;};
  const saveProjectQuality=async(id,upd)=>{const{error}=await supabase.from("projects").update(upd).eq("id",id);if(!error){setProjects(p=>p.map(x=>x.id===id?{...x,...upd}:x));setProjDetail(d=>d&&d.id===id?{...d,...upd}:d);showToast&&showToast("Đã lưu nghiệm thu tổng thể");onScoringChange?.();}else showToast&&showToast("Lỗi lưu nghiệm thu","error");};
  // Cập nhật trường bất kỳ của dự án (dùng cho Kết thúc/Khôi phục — cột locked)
  const updateProject=async(proj,fields)=>{const{error}=await supabase.from("projects").update(fields).eq("id",proj.id);if(!error){setProjects(p=>p.map(x=>x.id===proj.id?{...x,...fields}:x));setProjDetail(d=>d&&d.id===proj.id?{...d,...fields}:d);}else showToast&&showToast("Lỗi cập nhật dự án","error");};

  // ── Đề xuất & duyệt gia hạn "Hạn hoàn thành" dự án: Phụ trách chính đề xuất, chỉ BGĐ duyệt ──
  const [extRequestModal,setExtRequestModal]=useState(null); // dự án đang đề xuất
  const [extProposedDate,setExtProposedDate]=useState("");
  const [extReason,setExtReason]=useState("");
  const openExtRequestModal=p=>{setExtRequestModal(p);setExtProposedDate(p.deadline||"");setExtReason("");};
  const submitExtRequest=async()=>{
    const p=extRequestModal;
    if(!extProposedDate||(p.deadline&&extProposedDate<=p.deadline)){showToast&&showToast("Ngày đề xuất phải muộn hơn hạn hiện tại","error");return;}
    if(extReason.trim().length<5){showToast&&showToast("Vui lòng nêu rõ lý do xin gia hạn","error");return;}
    const upd={ext_proposed:extProposedDate,ext_reason:extReason.trim(),ext_requested_by:currentUser.full_name,ext_requested_at:new Date().toLocaleString("vi-VN")};
    const{error}=await supabase.from("projects").update(upd).eq("id",p.id);
    if(!error){setProjects(ps=>ps.map(x=>x.id===p.id?{...x,...upd}:x));setProjDetail(d=>d&&d.id===p.id?{...d,...upd}:d);showToast&&showToast("Đã gửi đề xuất gia hạn tới Ban Giám đốc");setExtRequestModal(null);setExtProposedDate("");setExtReason("");}
    else showToast&&showToast("Lỗi: "+(error.message||""),"error");
  };
  const [extDecideModal,setExtDecideModal]=useState(null); // {proj,mode:"approve"|"reject"}
  const [extDecideDate,setExtDecideDate]=useState("");
  const [extDecideNote,setExtDecideNote]=useState("");
  const openExtApprove=p=>{setExtDecideModal({proj:p,mode:"approve"});setExtDecideDate(p.ext_proposed||"");setExtDecideNote("");};
  const openExtReject=p=>{setExtDecideModal({proj:p,mode:"reject"});setExtDecideDate("");setExtDecideNote("");};
  const confirmExtDecision=async()=>{
    if(!extDecideModal)return;
    const p=extDecideModal.proj;
    const clear={ext_proposed:null,ext_reason:null,ext_requested_by:null,ext_requested_at:null};
    let upd,msg;
    if(extDecideModal.mode==="reject"){
      if(extDecideNote.trim().length<5){showToast&&showToast("Vui lòng nêu rõ lý do từ chối","error");return;}
      upd=clear;msg="Đã từ chối đề xuất gia hạn";
    }else{
      if(!extDecideDate){showToast&&showToast("Vui lòng chọn ngày duyệt","error");return;}
      if(extDecideDate>p.ext_proposed){showToast&&showToast("Không thể duyệt ngày muộn hơn ngày đề xuất","error");return;}
      if(extDecideDate!==p.ext_proposed&&extDecideNote.trim().length<5){showToast&&showToast("Bạn chọn ngày ngắn hơn đề xuất, vui lòng nêu rõ lý do","error");return;}
      upd={deadline:extDecideDate,...clear};msg="Đã duyệt gia hạn";
    }
    const{error}=await supabase.from("projects").update(upd).eq("id",p.id);
    if(!error){setProjects(ps=>ps.map(x=>x.id===p.id?{...x,...upd}:x));setProjDetail(d=>d&&d.id===p.id?{...d,...upd}:d);showToast&&showToast(msg);setExtDecideModal(null);setExtDecideDate("");setExtDecideNote("");}
    else showToast&&showToast("Lỗi: "+(error.message||""),"error");
  };

  return (<div style={{display:"flex",flexDirection:"column",gap:14}}>
    <div style={{display:"flex",gap:8,background:"#fff",borderRadius:10,border:"1px solid #e5e7eb",padding:8}}>
      {Object.entries(EXPENSE_TYPES).map(([key,v])=>(
        <button key={key} onClick={()=>{setExpenseTab(key);setStatusFilter(null);}} style={{flex:1,padding:"9px 8px",border:"none",borderRadius:7,background:expenseTab===key?"#059669":"transparent",color:expenseTab===key?"#fff":"#6b7280",cursor:"pointer",fontSize:isMobile?12:13,fontWeight:expenseTab===key?600:400}}>{v.icon} {v.label}</button>
      ))}
    </div>
    <div style={{display:"flex",justifyContent:"flex-end",gap:8}}><button onClick={()=>setShowReport(true)} style={{background:"#fff",color:"#1d4ed8",border:"1px solid #bfdbfe",borderRadius:8,padding:isMobile?"6px 12px":"7px 16px",fontSize:isMobile?12:13,cursor:"pointer",fontWeight:500}}>📊 Báo cáo</button>{canManageInvest&&<button onClick={openCreate} style={{background:"#059669",color:"#fff",border:"none",borderRadius:8,padding:isMobile?"6px 12px":"7px 16px",fontSize:isMobile?12:13,cursor:"pointer",fontWeight:500}}>+ Nhiệm vụ ngân sách</button>}</div>
    <div style={{background:"#fff",borderRadius:10,border:"1px solid #e5e7eb",padding:"10px 12px",display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
      <span style={{fontSize:12,color:"#6b7280",fontWeight:500}}>📅 Hạn hoàn thành:</span>
      <span style={{fontSize:12,color:"#6b7280"}}>Từ ngày</span>
      <ViDate value={dateFrom} onChange={e=>setDateFrom(e.target.value)} style={{padding:"6px 8px",border:"1px solid #d1d5db",borderRadius:7,fontSize:12}}/>
      <span style={{fontSize:12,color:"#6b7280"}}>Đến ngày</span>
      <ViDate value={dateTo} onChange={e=>setDateTo(e.target.value)} style={{padding:"6px 8px",border:"1px solid #d1d5db",borderRadius:7,fontSize:12}}/>
      {(dateFrom||dateTo)&&<button onClick={()=>{setDateFrom("");setDateTo("");}} style={{padding:"5px 10px",border:"1px solid #d1d5db",borderRadius:7,background:"#f9fafb",cursor:"pointer",fontSize:12,color:"#6b7280"}}>✕ Bỏ lọc ngày</button>}
    </div>
    <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr 1fr":"repeat(4,1fr)",gap:10}}>
      <div style={{background:"#fff",borderRadius:10,border:"1px solid #e5e7eb",padding:14}}><div style={{fontSize:11,color:"#6b7280"}}>Số dự án</div><div style={{fontSize:22,fontWeight:700,color:"#059669"}}>{baseProjects.length}</div></div>
      <div style={{background:"#fff",borderRadius:10,border:"1px solid #e5e7eb",padding:14}}><div style={{fontSize:11,color:"#6b7280"}}>Tổng mức ĐT</div><div style={{fontSize:16,fontWeight:700,color:"#1e40af"}}>{fmtMoney(invStats.budget)}</div></div>
      <div style={{background:"#fff",borderRadius:10,border:"1px solid #e5e7eb",padding:14}}><div style={{fontSize:11,color:"#6b7280"}}>Đã chi</div><div style={{fontSize:16,fontWeight:700,color:"#b45309"}}>{fmtMoney(invStats.spent)}</div></div>
      <div style={{background:"#fff",borderRadius:10,border:"1px solid #e5e7eb",padding:14}}><div style={{fontSize:11,color:"#6b7280"}}>Còn lại</div><div style={{fontSize:16,fontWeight:700,color:"#15803d"}}>{fmtMoney(invStats.budget-invStats.spent)}</div></div>
    </div>
    <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr 1fr":"repeat(4,1fr)",gap:10}}>
      <div onClick={()=>setStatusFilter(null)} style={{background:statusFilter===null?"#e0e7ff":"#eef2ff",borderRadius:10,border:"1.5px solid "+(statusFilter===null?"#6366f1":"#c7d2fe"),padding:14,cursor:"pointer"}}><div style={{fontSize:11,color:"#4f46e5",fontWeight:500}}>📁 Tất cả dự án</div><div style={{fontSize:22,fontWeight:700,color:"#4f46e5"}}>{baseProjects.length}</div></div>
      <div onClick={()=>setStatusFilter(statusFilter==="done"?null:"done")} style={{background:statusFilter==="done"?"#bbf7d0":"#f0fdf4",borderRadius:10,border:"1.5px solid "+(statusFilter==="done"?"#16a34a":"#bbf7d0"),padding:14,cursor:"pointer"}}><div style={{fontSize:11,color:"#15803d",fontWeight:500}}>✅ Hoàn thành</div><div style={{fontSize:22,fontWeight:700,color:"#15803d"}}>{statusCounts.done}</div></div>
      <div onClick={()=>setStatusFilter(statusFilter==="doing"?null:"doing")} style={{background:statusFilter==="doing"?"#bfdbfe":"#eff6ff",borderRadius:10,border:"1.5px solid "+(statusFilter==="doing"?"#3b82f6":"#bfdbfe"),padding:14,cursor:"pointer"}}><div style={{fontSize:11,color:"#1d4ed8",fontWeight:500}}>🔄 Đang thực hiện</div><div style={{fontSize:22,fontWeight:700,color:"#1d4ed8"}}>{statusCounts.doing}</div></div>
      <div onClick={()=>setStatusFilter(statusFilter==="overdue"?null:"overdue")} style={{background:statusFilter==="overdue"?"#fecaca":"#fef2f2",borderRadius:10,border:"1.5px solid "+(statusFilter==="overdue"?"#dc2626":"#fecaca"),padding:14,cursor:"pointer"}}><div style={{fontSize:11,color:"#dc2626",fontWeight:500}}>⚠️ Có bước trễ</div><div style={{fontSize:22,fontWeight:700,color:"#dc2626"}}>{statusCounts.overdue}</div></div>
    </div>
    {loading?(<div style={{padding:40,textAlign:"center",color:"#9ca3af"}}>Đang tải dự án…</div>):baseProjects.length===0?(
      <div style={{background:"#fff",borderRadius:10,border:"1px solid #e5e7eb",padding:40,textAlign:"center",color:"#9ca3af"}}><div style={{fontSize:40,marginBottom:8}}>💰</div><div style={{fontSize:14,marginBottom:4}}>Chưa có nhiệm vụ ngân sách nào</div>{canManageInvest&&<div style={{fontSize:12}}>Bấm "+ Nhiệm vụ ngân sách" ở góc trên để tạo mới</div>}</div>
    ):(
      <div style={{display:"flex",flexDirection:"column",gap:10}}>
        {statusFilter&&<div style={{display:"flex",alignItems:"center",gap:8,fontSize:13,color:"#6b7280"}}><span>Đang lọc: <b style={{color:statusFilter==="done"?"#15803d":statusFilter==="overdue"?"#dc2626":"#1d4ed8"}}>{statusFilter==="done"?"✅ Hoàn thành":statusFilter==="overdue"?"⚠️ Có bước trễ":"🔄 Đang thực hiện"}</b> ({filteredProjects.length} dự án)</span><button onClick={()=>setStatusFilter(null)} style={{padding:"2px 10px",border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:12}}>✕ Bỏ lọc</button></div>}
        {filteredProjects.length===0?<div style={{background:"#fff",borderRadius:10,border:"1px solid #e5e7eb",padding:30,textAlign:"center",color:"#9ca3af",fontSize:13}}>Không có dự án nào ở trạng thái này</div>:
      <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"repeat(2,1fr)",gap:12}}>
        {pagedProjects.map(p=>{const steps=parseJSON(p.steps,[]);const doneSteps=steps.filter(s=>s.status==="done").length;const pct=steps.length?Math.round(doneSteps/steps.length*100):0;const remain=(Number(p.total_budget)||0)-(Number(p.spent)||0);const overdueN=countOverdueSteps(steps);return(
          <div key={p.id} onClick={()=>setProjDetail(p)} style={{background:"#fff",borderRadius:12,border:"1px solid #e5e7eb",borderLeft:"4px solid "+(projStatus(p)==="done"?"#16a34a":projStatus(p)==="overdue"?"#dc2626":projStatus(p)==="pending"?"#94a3b8":"#3b82f6"),padding:16,cursor:"pointer"}} onMouseEnter={e=>e.currentTarget.style.boxShadow="0 4px 16px rgba(0,0,0,0.08)"} onMouseLeave={e=>e.currentTarget.style.boxShadow="none"}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8,marginBottom:10}}><div style={{fontWeight:600,fontSize:14,flex:1}}>{p.name}{overdueN>0&&<span style={{marginLeft:6,fontSize:10,background:"#fee2e2",color:"#b91c1c",padding:"1px 7px",borderRadius:8,fontWeight:600,whiteSpace:"nowrap"}}>⚠ {overdueN} trễ</span>}</div><div style={{display:"flex",flexDirection:"column",gap:4,alignItems:"flex-end",flexShrink:0}}><span style={{fontSize:10,fontWeight:600,padding:"2px 8px",borderRadius:8,whiteSpace:"nowrap",background:projStatus(p)==="done"?"#dcfce7":projStatus(p)==="overdue"?"#fee2e2":projStatus(p)==="pending"?"#f1f5f9":"#dbeafe",color:projStatus(p)==="done"?"#15803d":projStatus(p)==="overdue"?"#b91c1c":projStatus(p)==="pending"?"#64748b":"#1d4ed8"}}>{projStatus(p)==="done"?"✅ Hoàn thành":projStatus(p)==="overdue"?"⚠️ Có bước trễ":projStatus(p)==="pending"?"⬜ Chưa bắt đầu":"🔄 Đang thực hiện"}</span><span style={{background:DEPT_COLOR[p.dept]+"22",color:DEPT_COLOR[p.dept],fontSize:11,padding:"2px 8px",borderRadius:8}}>{p.dept}</span></div></div>
            <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:12}}><span style={{fontSize:11,background:"#f1f5f9",color:"#475569",padding:"2px 8px",borderRadius:8}}>{p.fund_source}</span>{p.leader_id&&(users||[]).find(u=>u.id===p.leader_id)&&<span style={{fontSize:11,background:"#fef3c7",color:"#92400e",padding:"2px 8px",borderRadius:8}}>⭐ {(users||[]).find(u=>u.id===p.leader_id)?.full_name}</span>}{getEmp(p.lead_eid)&&<span style={{fontSize:11,background:"#eef2ff",color:"#4338ca",padding:"2px 8px",borderRadius:8}}>👤 {getEmp(p.lead_eid)?.name}</span>}</div>
            <div style={{marginBottom:10}}><div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:4}}><span style={{color:"#6b7280"}}>Tiến độ quy trình</span><span style={{fontWeight:600,color:pct===100?"#15803d":"#1d4ed8"}}>{doneSteps}/{steps.length} bước · {pct}%</span></div><div style={{height:6,background:"#e5e7eb",borderRadius:6,overflow:"hidden"}}><div style={{height:"100%",width:pct+"%",background:pct===100?"#16a34a":"#3b82f6",borderRadius:6}}/></div></div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:6,fontSize:11,paddingTop:10,borderTop:"1px solid #f3f4f6"}}><div><div style={{color:"#9ca3af"}}>Tổng mức</div><div style={{fontWeight:600,color:"#1e40af"}}>{fmtMoney(p.total_budget)}</div></div><div><div style={{color:"#9ca3af"}}>Đã chi</div><div style={{fontWeight:600,color:"#b45309"}}>{fmtMoney(p.spent)}</div></div><div><div style={{color:"#9ca3af"}}>Còn lại</div><div style={{fontWeight:600,color:remain<0?"#dc2626":"#15803d"}}>{fmtMoney(remain)}</div></div></div>
            {p.quality_rating&&<div style={{marginTop:8,paddingTop:8,borderTop:"1px solid #f3f4f6",display:"flex",alignItems:"center",gap:6,fontSize:11}}><span style={{color:"#f59e0b"}}>{"★".repeat(p.quality_rating)}</span><span style={{fontWeight:600,color:"#92400e"}}>{PROJ_QUALITY_LABELS[p.quality_rating]}</span>{p.quality_on_time!==null&&<span style={{background:p.quality_on_time?"#dcfce7":"#fee2e2",color:p.quality_on_time?"#15803d":"#b91c1c",padding:"1px 6px",borderRadius:6}}>{p.quality_on_time?"✓ Đúng TĐ":"✗ Trễ TĐ"}</span>}{p.quality_on_budget!==null&&<span style={{background:p.quality_on_budget?"#dcfce7":"#fee2e2",color:p.quality_on_budget?"#15803d":"#b91c1c",padding:"1px 6px",borderRadius:6}}>{p.quality_on_budget?"✓ Trong NS":"✗ Vượt NS"}</span>}</div>}
          </div>);})}
      </div>}
      {filteredProjects.length>PAGE_SIZE&&<div style={{display:"flex",justifyContent:"center",alignItems:"center",gap:10,padding:"6px 0"}}><button disabled={page===1} onClick={()=>setPage(p=>p-1)} style={{padding:"6px 12px",border:"1px solid #d1d5db",borderRadius:7,background:"#fff",cursor:page===1?"default":"pointer",opacity:page===1?0.5:1,fontSize:13}}>◀</button><span style={{fontSize:13,color:"#6b7280"}}>Trang {page}/{totalPages}</span><button disabled={page===totalPages} onClick={()=>setPage(p=>p+1)} style={{padding:"6px 12px",border:"1px solid #d1d5db",borderRadius:7,background:"#fff",cursor:page===totalPages?"default":"pointer",opacity:page===totalPages?0.5:1,fontSize:13}}>▶</button></div>}
      </div>
    )}

    {projForm&&(<div onClick={()=>setProjForm(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.45)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:60,padding:isMobile?"12px 8px":16}}><div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:12,width:"100%",maxWidth:560,maxHeight:"85vh",overflowY:"auto",boxShadow:"0 8px 32px rgba(0,0,0,0.18)"}}>
      <div style={{padding:"14px 18px",borderBottom:"1px solid #e5e7eb",display:"flex",justifyContent:"space-between",alignItems:"center",position:"sticky",top:0,background:"#fff",zIndex:1}}><span style={{fontWeight:600,fontSize:15}}>{projForm.id?"Chỉnh sửa dự án":"Tạo dự án đầu tư"}</span><button onClick={()=>setProjForm(null)} style={{background:"none",border:"none",cursor:"pointer",fontSize:20,color:"#9ca3af"}}>✕</button></div>
      <div style={{padding:18,display:"flex",flexDirection:"column",gap:12}}>
        <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Tên dự án *</label><input value={projForm.name} onChange={e=>setProjForm(f=>({...f,name:e.target.value}))} placeholder="VD: Xây dựng hệ thống IOC giai đoạn 2" style={inp}/></div>
        {!projForm.id&&<div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Áp dụng mẫu quy trình</label><div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"1fr 1fr",gap:8}}>{Object.entries(INV_TEMPLATES).map(([key,tpl])=><button key={key} onClick={()=>setProjForm(f=>({...f,steps:JSON.stringify(tpl.steps.map((s,i)=>({...s,id:i+1,status:"pending",start:"",end:"",note:"",attachments:[],lead_eid:"",collab_eids:[]})))}))} style={{padding:"8px",border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:12,fontWeight:500,textAlign:"left"}}>{tpl.name} <span style={{color:"#9ca3af"}}>({tpl.steps.length} bước)</span></button>)}</div><div style={{fontSize:11,color:"#9ca3af",marginTop:4}}>Chọn mẫu để nạp các bước. Sau khi tạo, có thể sửa/thêm/xóa và phân công từng bước.</div></div>}
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
          <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Lãnh đạo phụ trách</label><select value={projForm.leader_id} onChange={e=>setProjForm(f=>({...f,leader_id:e.target.value}))} style={inp}><option value="">— Chọn lãnh đạo —</option>{leaders.map(u=><option key={u.id} value={u.id}>{u.full_name}</option>)}</select></div>
          <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Nguồn vốn</label><select value={projForm.fund_source} onChange={e=>setProjForm(f=>({...f,fund_source:e.target.value}))} style={inp}>{FUND_SOURCES.map(s=><option key={s} value={s}>{s}</option>)}</select></div>
          <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Phân loại</label><select value={projForm.expense_type||"operating"} onChange={e=>setProjForm(f=>({...f,expense_type:e.target.value}))} style={inp}>{Object.entries(EXPENSE_TYPES).map(([k,v])=><option key={k} value={k}>{v.icon} {v.label}</option>)}</select></div>
          <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Tổng mức đầu tư (đ)</label><input type="number" value={projForm.total_budget} onChange={e=>setProjForm(f=>({...f,total_budget:e.target.value}))} style={inp}/></div>
          <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Đã chi (đ)</label><input type="number" value={projForm.spent} onChange={e=>setProjForm(f=>({...f,spent:e.target.value}))} style={inp}/></div>
          <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Phụ trách chính</label><select value={projForm.lead_eid} onChange={e=>setProjForm(f=>({...f,lead_eid:e.target.value}))} style={inp}><option value="">— Chọn —</option>{(employees||[]).map(e=><option key={e.id} value={e.id}>{e.name} ({e.dept} - {e.role})</option>)}</select></div>
          <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Hạn hoàn thành</label>{(!projForm.id||isBGD)?<ViDate value={projForm.deadline} onChange={e=>setProjForm(f=>({...f,deadline:e.target.value}))} style={inp}/>:<div style={{...inp,background:"#f9fafb",color:"#6b7280"}} title="Chỉ Ban Giám đốc mới đổi được hạn hoàn thành sau khi tạo">{projForm.deadline||"—"} 🔒</div>}</div>
        </div>
        {(isBGD||projForm.lead_eid!==myEid)&&<div><div style={{fontSize:12,color:"#6b7280",marginBottom:4}}>Điểm KPI cho người phụ trách chính khi dự án được nghiệm thu:</div><CatalogPicker items={catalog} dept={getEmp(projForm.lead_eid)?.dept||projForm.dept} value={projForm.catalog_code} inp={inp} onPick={it=>setProjForm(f=>({...f,catalog_code:it?.code||null}))}/></div>}
        <div style={{border:"1px solid #e5e7eb",borderRadius:10,overflow:"hidden"}}><div style={{padding:"8px 12px",background:"#f8fafc",borderBottom:"1px solid #e5e7eb",display:"flex",alignItems:"center",gap:6}}><span>👥</span><span style={{fontWeight:500,fontSize:13}}>Thành viên dự án</span>{parseJSON(projForm.member_eids,[]).length>0&&<span style={{background:"#dcfce7",color:"#15803d",fontSize:11,padding:"1px 8px",borderRadius:10}}>{parseJSON(projForm.member_eids,[]).length}</span>}</div><div style={{padding:10,display:"flex",flexWrap:"wrap",gap:6,maxHeight:160,overflowY:"auto"}}>{(employees||[]).map(e=>{const sel=parseJSON(projForm.member_eids,[]).includes(e.id);const isLead=projForm.lead_eid===e.id;return(<button key={e.id} disabled={isLead} onClick={()=>{const m=parseJSON(projForm.member_eids,[]);const nm=sel?m.filter(x=>x!==e.id):[...m,e.id];setProjForm(f=>({...f,member_eids:JSON.stringify(nm)}));}} style={{padding:"4px 10px",border:"1.5px solid "+(sel?"#16a34a":"#e5e7eb"),borderRadius:20,background:sel?"#dcfce7":"#fff",color:sel?"#15803d":"#6b7280",cursor:isLead?"default":"pointer",fontSize:12,fontWeight:sel?600:400,opacity:isLead?0.4:1}}>{sel&&"✓ "}{e.name} <span style={{fontSize:10,opacity:0.7}}>({e.dept})</span>{isLead&&" (PT chính)"}</button>);})}</div></div>
        <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Ghi chú</label><textarea value={projForm.note} onChange={e=>setProjForm(f=>({...f,note:e.target.value}))} rows={2} style={{...inp,resize:"vertical"}}/></div>
        {projForm.total_budget>0&&<div style={{fontSize:12,padding:"8px 12px",background:"#f0fdf4",borderRadius:8,color:"#15803d"}}>Còn lại: <b>{fmtMoney((Number(projForm.total_budget)||0)-(Number(projForm.spent)||0))}</b></div>}
      </div>
      <div style={{padding:"0 18px 18px",display:"flex",gap:10,justifyContent:"flex-end"}}><button onClick={()=>setProjForm(null)} style={{padding:"8px 16px",border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:13}}>Hủy</button><button onClick={saveProject} disabled={saving} style={{padding:"8px 16px",background:"#059669",color:"#fff",border:"none",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:600}}>{saving?"Đang lưu…":(projForm.id?"Cập nhật":"Tạo dự án")}</button></div>
    </div></div>)}

    {/* ── ĐỀ XUẤT GIA HẠN HẠN HOÀN THÀNH DỰ ÁN (Phụ trách chính) ── */}
    {extRequestModal&&(
      <div onClick={()=>setExtRequestModal(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:90,padding:16}}>
        <div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:440,boxShadow:"0 12px 40px rgba(0,0,0,0.2)"}}>
          <div style={{padding:"16px 20px",borderBottom:"1px solid #e5e7eb",display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
            <div><div style={{fontWeight:700,fontSize:15}}>📅 Đề xuất gia hạn dự án</div><div style={{fontSize:12,color:"#6b7280",marginTop:2}}>{extRequestModal.name}</div></div>
            <button onClick={()=>setExtRequestModal(null)} style={{background:"none",border:"none",cursor:"pointer",fontSize:20,color:"#9ca3af"}}>✕</button>
          </div>
          <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:14}}>
            <div style={{padding:"10px 14px",background:"#eff6ff",border:"1px solid #bfdbfe",borderRadius:8,fontSize:12,color:"#1d4ed8"}}>Hạn hoàn thành hiện tại: <b>{fmtDate(extRequestModal.deadline)||"— (chưa đặt)"}</b>. Đề xuất sẽ được gửi tới Ban Giám đốc để duyệt.</div>
            <div>
              <label style={{fontSize:12,color:"#374151",fontWeight:600,display:"block",marginBottom:6}}>Đề xuất gia hạn đến ngày <span style={{color:"#dc2626"}}>*</span></label>
              <ViDate min={extRequestModal.deadline||undefined} value={extProposedDate} onChange={e=>setExtProposedDate(e.target.value)} style={inp}/>
            </div>
            <div>
              <label style={{fontSize:12,color:"#374151",fontWeight:600,display:"block",marginBottom:6}}>Lý do xin gia hạn <span style={{color:"#dc2626"}}>*</span></label>
              <textarea value={extReason} onChange={e=>setExtReason(e.target.value)} placeholder="Nêu rõ lý do cần thêm thời gian... (ít nhất 5 ký tự)" rows={3} style={{...inp,resize:"vertical"}}/>
            </div>
            <div style={{display:"flex",gap:8}}>
              <button onClick={()=>setExtRequestModal(null)} style={{flex:1,padding:10,border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:13,color:"#374151"}}>Hủy</button>
              <button onClick={submitExtRequest} style={{flex:2,padding:10,border:"none",borderRadius:8,background:"#4f46e5",color:"#fff",cursor:"pointer",fontSize:13,fontWeight:600}}>Gửi đề xuất</button>
            </div>
          </div>
        </div>
      </div>
    )}
    {/* ── DUYỆT/TỪ CHỐI ĐỀ XUẤT GIA HẠN DỰ ÁN (chỉ Ban Giám đốc) ── */}
    {extDecideModal&&(
      <div onClick={()=>setExtDecideModal(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:90,padding:16}}>
        <div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:440,boxShadow:"0 12px 40px rgba(0,0,0,0.2)"}}>
          <div style={{padding:"16px 20px",borderBottom:"1px solid #e5e7eb",display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
            <div><div style={{fontWeight:700,fontSize:15}}>{extDecideModal.mode==="approve"?"✅ Duyệt gia hạn dự án":"✖ Từ chối gia hạn dự án"}</div><div style={{fontSize:12,color:"#6b7280",marginTop:2}}>{extDecideModal.proj.name}</div></div>
            <button onClick={()=>setExtDecideModal(null)} style={{background:"none",border:"none",cursor:"pointer",fontSize:20,color:"#9ca3af"}}>✕</button>
          </div>
          <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:14}}>
            <div style={{padding:"10px 14px",background:"#f8fafc",borderRadius:8,fontSize:12,color:"#374151"}}>
              <div style={{marginBottom:4}}><b>{extDecideModal.proj.ext_requested_by}</b> đề xuất gia hạn đến <b>{fmtDate(extDecideModal.proj.ext_proposed)}</b> (hạn hiện tại: {fmtDate(extDecideModal.proj.deadline)||"—"})</div>
              {extDecideModal.proj.ext_reason&&<div style={{fontStyle:"italic",color:"#6b7280"}}>"{extDecideModal.proj.ext_reason}"</div>}
            </div>
            {extDecideModal.mode==="approve"?(<>
              <div>
                <label style={{fontSize:12,color:"#374151",fontWeight:600,display:"block",marginBottom:6}}>Duyệt đến ngày <span style={{color:"#dc2626"}}>*</span></label>
                <ViDate max={extDecideModal.proj.ext_proposed} value={extDecideDate} onChange={e=>setExtDecideDate(e.target.value)} style={inp}/>
                <div style={{fontSize:11,color:"#9ca3af",marginTop:4}}>Chỉ được duyệt đúng ngày đề xuất hoặc ngắn hơn.</div>
              </div>
              <div>
                <label style={{fontSize:12,color:"#374151",fontWeight:600,display:"block",marginBottom:6}}>Lý do {extDecideDate!==extDecideModal.proj.ext_proposed?<span style={{color:"#dc2626"}}>* (bắt buộc vì ngắn hơn đề xuất)</span>:"(không bắt buộc)"}</label>
                <input value={extDecideNote} onChange={e=>setExtDecideNote(e.target.value)} placeholder="Vì sao rút ngắn so với đề xuất..." style={inp}/>
              </div>
            </>):(
              <div>
                <label style={{fontSize:12,color:"#374151",fontWeight:600,display:"block",marginBottom:6}}>Lý do từ chối <span style={{color:"#dc2626"}}>*</span></label>
                <textarea value={extDecideNote} onChange={e=>setExtDecideNote(e.target.value)} placeholder="Nêu rõ lý do từ chối gia hạn... (ít nhất 5 ký tự)" rows={3} style={{...inp,resize:"vertical"}}/>
              </div>
            )}
            <div style={{display:"flex",gap:8}}>
              <button onClick={()=>setExtDecideModal(null)} style={{flex:1,padding:10,border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:13,color:"#374151"}}>Hủy</button>
              <button onClick={confirmExtDecision} style={{flex:2,padding:10,border:"none",borderRadius:8,background:extDecideModal.mode==="approve"?"#16a34a":"#dc2626",color:"#fff",cursor:"pointer",fontSize:13,fontWeight:600}}>{extDecideModal.mode==="approve"?"Xác nhận duyệt":"Xác nhận từ chối"}</button>
            </div>
          </div>
        </div>
      </div>
    )}

    {projDetail&&(<ProjectDetail catalog={catalog} holidays={holidays} proj={projDetail} onClose={()=>setProjDetail(null)} canManage={canManageInvest} getEmp={getEmp} employees={employees} users={users} isMobile={isMobile} onEdit={()=>{setProjForm({...projDetail,total_budget:projDetail.total_budget||0,spent:projDetail.spent||0,member_eids:projDetail.member_eids||"[]",leader_id:projDetail.leader_id||""});setProjDetail(null);}} onDelete={()=>deleteProject(projDetail.id)} onUpdateSteps={updateProjectSteps} onUpdateProject={updateProject} onSaveQuality={saveProjectQuality} uploadFiles={uploadFiles} uploadingFiles={uploadingFiles} inp={inp} currentUser={currentUser} showToast={showToast} onProposeExt={()=>openExtRequestModal(projDetail)} onApproveExt={()=>openExtApprove(projDetail)} onRejectExt={()=>openExtReject(projDetail)}/>)}

    {showReport&&(<div onClick={()=>setShowReport(false)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:60,padding:isMobile?"12px 8px":16}}><div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:920,maxHeight:"85vh",overflowY:"auto",boxShadow:"0 12px 40px rgba(0,0,0,0.2)"}}>
      <div style={{padding:"16px 20px",borderBottom:"1px solid #e5e7eb",display:"flex",justifyContent:"space-between",alignItems:"center",position:"sticky",top:0,background:"#fff",zIndex:2}}><span style={{fontWeight:700,fontSize:16}}>📊 Báo cáo tiến độ Nhiệm vụ ngân sách</span><button onClick={()=>setShowReport(false)} style={{background:"none",border:"none",cursor:"pointer",fontSize:20,color:"#9ca3af"}}>✕</button></div>
      <div style={{padding:20}}>
        <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr 1fr":"repeat(4,1fr)",gap:10,marginBottom:18}}>
          <div style={{background:"#f0fdf4",borderRadius:10,padding:14}}><div style={{fontSize:11,color:"#6b7280"}}>Số dự án</div><div style={{fontSize:20,fontWeight:700,color:"#059669"}}>{reportRows.length}</div></div>
          <div style={{background:"#eff6ff",borderRadius:10,padding:14}}><div style={{fontSize:11,color:"#6b7280"}}>Tổng mức ĐT</div><div style={{fontSize:14,fontWeight:700,color:"#1e40af"}}>{fmtMoney(invStats.budget)}</div></div>
          <div style={{background:"#fffbeb",borderRadius:10,padding:14}}><div style={{fontSize:11,color:"#6b7280"}}>Đã chi</div><div style={{fontSize:14,fontWeight:700,color:"#b45309"}}>{fmtMoney(invStats.spent)}</div></div>
          <div style={{background:"#fef2f2",borderRadius:10,padding:14}}><div style={{fontSize:11,color:"#6b7280"}}>Tổng bước trễ hạn</div><div style={{fontSize:20,fontWeight:700,color:"#dc2626"}}>{reportRows.reduce((s,r)=>s+r.overdue,0)}</div></div>
        </div>
        <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"3fr 2fr",gap:16,marginBottom:18}}>
          <div style={{background:"#fff",border:"1px solid #e5e7eb",borderRadius:10,padding:14}}><div style={{fontSize:12,fontWeight:600,marginBottom:10}}>Tiến độ từng dự án (%)</div><ResponsiveContainer width="100%" height={Math.max(180,reportChart.length*38)}><BarChart data={reportChart} layout="vertical" margin={{left:8,right:16}}><XAxis type="number" domain={[0,100]} tick={{fontSize:10}}/><YAxis type="category" dataKey="name" width={100} tick={{fontSize:10}}/><Tooltip/><Bar dataKey="Tiến độ" fill="#3b82f6" radius={[0,4,4,0]}/></BarChart></ResponsiveContainer></div>
          <div style={{background:"#fff",border:"1px solid #e5e7eb",borderRadius:10,padding:14}}><div style={{fontSize:12,fontWeight:600,marginBottom:10}}>Trạng thái các bước</div>{statusPie.length>0?<ResponsiveContainer width="100%" height={200}><PieChart><Pie data={statusPie} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70} label={({name,value})=>`${value}`}>{statusPie.map((e,i)=><Cell key={i} fill={e.fill}/>)}</Pie><Tooltip/></PieChart></ResponsiveContainer>:<div style={{textAlign:"center",color:"#9ca3af",padding:40,fontSize:13}}>Chưa có bước nào</div>}<div style={{display:"flex",flexWrap:"wrap",gap:8,justifyContent:"center",marginTop:8}}>{statusPie.map((e,i)=><span key={i} style={{fontSize:11,display:"inline-flex",alignItems:"center",gap:4}}><span style={{width:10,height:10,borderRadius:2,background:e.fill,display:"inline-block"}}/>{e.name}: {e.value}</span>)}</div></div>
        </div>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}><div style={{fontWeight:600,fontSize:14}}>Bảng chi tiết</div><div style={{display:"flex",gap:8}}><button onClick={exportReportCSV} style={{padding:"6px 12px",border:"1px solid #86efac",borderRadius:7,background:"#f0fdf4",cursor:"pointer",fontSize:12,color:"#15803d"}}>⬇ CSV (Excel)</button><button onClick={exportReportPDF} style={{padding:"6px 12px",border:"1px solid #fca5a5",borderRadius:7,background:"#fef2f2",cursor:"pointer",fontSize:12,color:"#dc2626"}}>🖨 PDF / In</button></div></div>
        <div style={{overflowX:"auto",border:"1px solid #e5e7eb",borderRadius:10}}>
          <table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:720}}>
            <thead><tr style={{background:"#f8fafc"}}>{["Dự án","Nguồn vốn","Lãnh đạo PT","Phụ trách","TV","Tiến độ","Trễ","CL bước","Nghiệm thu","Tổng mức","Đã chi","Còn lại"].map(h=><th key={h} style={{padding:"8px 10px",textAlign:"left",borderBottom:"1px solid #e5e7eb",fontWeight:600,color:"#475569",whiteSpace:"nowrap"}}>{h}</th>)}</tr></thead>
            <tbody>{reportRows.length===0?<tr><td colSpan={12} style={{padding:24,textAlign:"center",color:"#9ca3af"}}>Chưa có dự án</td></tr>:reportRows.map(r=>(<tr key={r.id} style={{borderBottom:"1px solid #f3f4f6"}}>
              <td style={{padding:"8px 10px",fontWeight:500}}>{r.name}</td>
              <td style={{padding:"8px 10px",color:"#6b7280"}}>{r.fund}</td>
              <td style={{padding:"8px 10px"}}>{r.leader}</td>
              <td style={{padding:"8px 10px"}}>{r.lead}</td>
              <td style={{padding:"8px 10px",textAlign:"center"}}>{r.members}</td>
              <td style={{padding:"8px 10px"}}><div style={{display:"flex",alignItems:"center",gap:6}}><div style={{flex:1,minWidth:50,height:6,background:"#e5e7eb",borderRadius:6,overflow:"hidden"}}><div style={{height:"100%",width:r.pct+"%",background:r.pct===100?"#16a34a":"#3b82f6"}}/></div><span style={{fontSize:11,fontWeight:600,color:r.pct===100?"#15803d":"#1d4ed8"}}>{r.pct}%</span></div><div style={{fontSize:10,color:"#9ca3af"}}>{r.done}/{r.total} bước</div></td>
              <td style={{padding:"8px 10px",textAlign:"center"}}>{r.overdue>0?<span style={{background:"#fee2e2",color:"#b91c1c",padding:"1px 8px",borderRadius:8,fontWeight:600,fontSize:11}}>{r.overdue}</span>:<span style={{color:"#9ca3af"}}>0</span>}</td>
              <td style={{padding:"8px 10px",textAlign:"center"}}>{r.avgStepQ?<span style={{fontSize:11,color:"#92400e",fontWeight:600}}>{r.avgStepQ}/3</span>:<span style={{color:"#d1d5db",fontSize:11}}>—</span>}</td>
              <td style={{padding:"8px 10px"}}>{r.projQ?<div><div style={{color:"#f59e0b",fontSize:12}}>{"★".repeat(r.projQ)}</div><div style={{fontSize:10,display:"flex",gap:4}}>{r.on_time!==null&&<span style={{color:r.on_time?"#15803d":"#b91c1c"}}>{r.on_time?"✓TĐ":"✗TĐ"}</span>}{r.on_budget!==null&&<span style={{color:r.on_budget?"#15803d":"#b91c1c"}}>{r.on_budget?"✓NS":"✗NS"}</span>}</div></div>:<span style={{color:"#d1d5db",fontSize:11}}>—</span>}</td>
              <td style={{padding:"8px 10px",textAlign:"right",color:"#1e40af",fontWeight:500,whiteSpace:"nowrap"}}>{fmtMoney(r.budget)}</td>
              <td style={{padding:"8px 10px",textAlign:"right",color:"#b45309",whiteSpace:"nowrap"}}>{fmtMoney(r.spent)}</td>
              <td style={{padding:"8px 10px",textAlign:"right",color:r.remain<0?"#dc2626":"#15803d",fontWeight:500,whiteSpace:"nowrap"}}>{fmtMoney(r.remain)}</td>
            </tr>))}</tbody>
          </table>
        </div>
      </div>
    </div></div>)}
  </div>);
}
