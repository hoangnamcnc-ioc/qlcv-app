// AI ĐƯỢC DUYỆT / CHẤM ĐIỂM CHO AI — hàm thuần, có test.
//  • Không ai tự duyệt, tự chấm việc của chính mình (trừ Admin/Ban Giám đốc).
//  • Việc của Phó phòng: Trưởng phòng hoặc Ban Giám đốc. Việc của Trưởng phòng: Ban Giám đốc.
const HEAD = ["Trưởng phòng", "TP. HCTH"], DEPUTY = ["Phó trưởng phòng", "PP. HCTH"];
export const empLevel = e => (HEAD.includes(e?.role) ? 3 : DEPUTY.includes(e?.role) ? 2 : 1);
const userLevel = role => (["manager", "manager_hcth"].includes(role) ? 3 : role === "deputy_manager" ? 2 : 1);
export const isTop = user => ["admin", "director"].includes(user?.role);

export const canJudge = (user, assignee) => {
  if (!user) return false;
  if (isTop(user)) return true;
  if (!assignee) return true;
  if (assignee.id === user.employee_id) return false;
  const lv = empLevel(assignee);
  return lv === 1 || userLevel(user.role) > lv;
};
// Việc mà người giao không được tự duyệt (tự giao cho mình, hoặc giao cho cấp ngang/cao hơn) → chuyển lên cấp trên.
export const isRoutedApprover = ({ user, userDept, task, assignee, assigner, employees }) => {
  if (!user || !assignee || task.self_created || !assigner || canJudge(assigner, assignee)) return false;
  if (!canJudge(user, assignee)) return false;
  const headExists = (employees || []).some(e => e.dept === assignee.dept && !e.left_at && empLevel(e) === 3 && e.id !== assignee.id);
  if (empLevel(assignee) < 3 && headExists) return userLevel(user.role) === 3 && userDept === assignee.dept;
  return user.role === "director";
};
// Tên người ĐANG được chờ duyệt một việc (để hiển thị) — cùng quy tắc với isRoutedApprover.
export const approverName = (task, employees, users) => {
  const assignee = (employees || []).find(e => e.id === task.eid);
  const assigner = task.self_created ? null : (users || []).find(u => u.id === task.created_by_id);
  const fw = !task.self_created && task.forwarded_by ? (users || []).find(u => (task.forwarded_by_id ? u.id === task.forwarded_by_id : u.full_name === task.forwarded_by)) : null;
  if (!task.self_created && task.forwarded_by && (fw ? canJudge(fw, assignee) : empLevel(assignee) === 1)) return task.forwarded_by; // Phó chuyển việc cho chính mình thì không tính
  if (assigner && canJudge(assigner, assignee)) return assigner.full_name;
  if (!assigner && !task.self_created && task.created_by_name && empLevel(assignee) === 1) return task.created_by_name;
  const head = (employees || []).find(e => e.dept === (assignee?.dept || task.dept) && !e.left_at && empLevel(e) === 3 && e.id !== task.eid);
  return empLevel(assignee) < 3 && head ? head.name : "Ban Giám đốc";
};
// Lượt "Lãnh đạo phòng" của tiêu chí chung.
export const canScoreDept = (user, me, emp) => userLevel(user?.role) > 1 && !!me && !!emp && emp.dept === me.dept && canJudge(user, emp);
// Xác nhận trường hợp hỗ trợ/vận hành: lãnh đạo đúng phòng của người xử lý hoặc Ban Giám đốc; không xác nhận trường hợp mình có tham gia.
export const canVerifySupport = (user, myDept, handler, collabEids = []) => {
  if (isTop(user)) return true;
  if (userLevel(user?.role) < 2 || !handler || handler.dept !== myDept) return false;
  return canJudge(user, handler) && !collabEids.includes(user.employee_id);
};
