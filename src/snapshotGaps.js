import { commonFinal } from "./kpiFramework.js";

const parse = v => { if (!v) return null; if (typeof v === "object") return v; try { return JSON.parse(v); } catch { return null; } };

// Những gì còn THIẾU trước khi chốt sổ điểm tháng (month1 = 1–12):
//  noCommon  = người đủ điều kiện chấm nhưng chưa có điểm tiêu chí chung (điểm chốt sẽ chỉ là tạm tính)
//  notCenter = đã có điểm nhưng lãnh đạo Trung tâm chưa chấm đủ
//  noProduct = số việc có hạn trong tháng chưa gắn sản phẩm Bảng KPI (chưa được tính điểm)
//  pending   = số việc có hạn trong tháng đang chờ duyệt hoàn thành (chưa được tính điểm)
// rows = các dòng sắp chốt; tasks = nhiệm vụ kèm status.
export function snapshotGaps(rows, kpiCommon, tasks, year, month1) {
  const noCommon = [], notCenter = [];
  for (const r of rows) {
    if (!r.eligible) continue;
    const k = (kpiCommon || []).find(x => x.eid === r.eid && x.year === year && x.month === month1);
    const c = k && commonFinal({ self: parse(k.self), dept: parse(k.dept), center: parse(k.center) });
    if (!c) noCommon.push(r.name); else if (c.from !== "center") notCenter.push(r.name);
  }
  const ym = `${year}-${String(month1).padStart(2, "0")}`;
  const inMonth = (tasks || []).filter(t => String(t.deadline || "").startsWith(ym));
  const pending = inMonth.filter(t => t.status === "pending_approval").length;
  const noProduct = inMonth.filter(t => !(Number(t.weight) > 0)).length;
  return { noCommon, notCenter, pending, noProduct, ready: !noCommon.length && !notCenter.length && !pending && !noProduct };
}
