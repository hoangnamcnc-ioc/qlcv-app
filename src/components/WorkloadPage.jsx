import WorkloadBalance from "./WorkloadBalance";
import Employees from "./Employees";

// Menu "Công việc" → Khối lượng việc (bảng thống kê theo phòng) và Cân bằng khối lượng.
// Tách khỏi "QL Nhân sự" để mục đó chỉ còn danh sách & thông tin nhân sự.
export default function WorkloadPage(props) {
  const card = { background: "#fff", borderRadius: 10, border: "1px solid #e5e7eb", padding: 16 };
  if (props.mode === "workbalance") {
    if (!props.canCreate) return null;
    return <WorkloadBalance employees={props.employees} currentUser={props.currentUser} loadInfo={props.loadInfo} hoursInfo={props.hoursInfo} annualHours={props.kpiGlobal?.annualHours || 1888} leave={props.kpiLeave || {}} saveLeaveDays={props.saveLeaveDays} card={card} />;
  }
  return <Employees {...props} canCreate={props.canManageHR} isAdmin={props.canManageHR} />;
}
