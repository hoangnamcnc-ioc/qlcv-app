// TẠO VIỆC ĐỊNH KỲ — quy tắc dùng chung cho máy chủ (deploy/api-server/recurring.js) và trình duyệt. Hàm thuần, có test.
//  • Việc hằng ngày: không tạo vào T7/CN/lễ và ngày người đó nghỉ; hạn = ngày làm việc kế tiếp mà người đó có mặt.
//  • Việc khác: vẫn tạo; hạn rơi vào ngày nghỉ thì dời sang ngày làm việc kế tiếp.
//  • Lâu không chạy thì không tạo bù dồn dập: lịch được đẩy tới kỳ kế tiếp SAU hôm nay.
import { getNextDate, addDays } from "./helpers.js";
import { isOffDay } from "./stepTasks.js";
import { isOnLeave } from "./leaveDates.js";

export const dueTemplates = (templates, todayStr) => (templates || []).filter(t => t.active && t.next_date && t.next_date <= todayStr && t.last_created !== todayStr);

// Trả { task, patch }: task = null khi kỳ này không cần tạo; patch = lịch mới của mẫu.
export function planTemplate(tpl, { todayStr, holidays = [], leaves = [], catalog = [], at = "" }) {
  let next = getNextDate(tpl.next_date, tpl.frequency);
  for (let i = 0; i < 800 && next <= todayStr; i++) next = getNextDate(next, tpl.frequency);
  const patch = { next_date: next, last_created: todayStr };
  const daily = tpl.frequency === "daily", away = d => isOffDay(d, holidays) || isOnLeave(leaves, tpl.eid, d);
  if (daily && away(todayStr)) return { task: null, patch };
  let deadline = addDays(new Date(todayStr + "T00:00:00"), daily ? 1 : tpl.deadline_days || 7);
  for (let i = 0; i < 400 && away(deadline); i++) deadline = addDays(new Date(deadline + "T00:00:00"), 1);
  // created_by_* lấy theo người tạo mẫu để chính người đó duyệt được. Mã việc = mẫu + ngày: nhiều máy cùng chạy cũng chỉ ra MỘT việc.
  const task = {
    id: `t_${tpl.id}_${todayStr}`, title: `🔄 ${tpl.title}`, description: tpl.description || "", dept: tpl.dept, eid: tpl.eid, prio: tpl.prio, deadline, completed: false, created: todayStr, progress: 0,
    attachments: "[]", collab_eids: tpl.collab_eids || "[]", collab_note: tpl.collab_note || "", template_id: tpl.id, weight: catalog.find(c => c.code === tpl.catalog_code)?.coef ?? 0,
    ...(tpl.catalog_code ? { catalog_code: tpl.catalog_code } : {}), ...(Number(tpl.qty) > 1 ? { qty: Number(tpl.qty) } : {}),
    created_by_id: tpl.created_by_id || null, created_by_name: tpl.created_by || "", forwarded_by: "", history: JSON.stringify([{ action: `Tạo tự động từ mẫu định kỳ "${tpl.title}"`, by: "Hệ thống", at }]),
    rating: "", rating_note: "", rated_by: "", rated_at: "", late_reason: "", late_note: "",
  };
  return { task, patch };
}
