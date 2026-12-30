// ĐỊNH MỨC GIỜ CÔNG (1888 giờ/năm) — chỉ để theo dõi giao đủ việc hay chưa, KHÔNG đổi điểm KPI.
export const HOURS_PER_DAY = 8;
export const ASSUMED_DIFFICULTY = 2.5; // độ khó giả định khi việc không có giờ công trong danh mục
export const LOAD_LOW = 80, LOAD_HIGH = 110; // % định mức: dưới = thiếu việc, trên = quá tải
// Hệ số quy đổi = giờ × độ khó / 5  →  giờ ≈ hệ số × 5 / độ khó
export const taskHours = (task, catalogByCode) => {
  const h = Number(catalogByCode?.get(task.catalog_code)?.hours), k = (Number(task.qty) > 0 ? Number(task.qty) : 1) * (task.share ?? 1); // số lượng × phần của người này
  if (task.catalog_code && h > 0) return { hours: h * k, estimated: false };
  if (!task.catalog_code && task.kpi_set_by && Number(task.est_hours) > 0) return { hours: Number(task.est_hours) * k, estimated: false };
  return { hours: (Number(task.weight) || 0) * 5 / ASSUMED_DIFFICULTY, estimated: true };
};
// 1888 giờ đã trừ phép năm; leaveDays chỉ gồm nghỉ NGOÀI phép năm (ốm, thai sản, không lương, đi học)
export const monthNormHours = (annualHours, leaveDays = 0) => Math.max(0, annualHours / 12 - HOURS_PER_DAY * (Number(leaveDays) || 0));
export const loadLevel = pct => (pct == null ? null : pct < LOAD_LOW ? "low" : pct > LOAD_HIGH ? "high" : "ok");
export function hoursSummary(tasks, catalogByCode, annualHours, leaveDays) {
  let hours = 0, est = 0, adhoc = 0;
  for (const t of tasks) { const r = taskHours(t, catalogByCode); hours += r.hours; if (r.estimated) est += r.hours; if (t.adhoc) adhoc += r.hours; }
  const norm = monthNormHours(annualHours, leaveDays);
  const pct = norm > 0 ? Math.round(hours / norm * 100) : null;
  return { hours: Math.round(hours * 10) / 10, norm: Math.round(norm * 10) / 10, pct, level: loadLevel(pct), estimatedPct: hours ? Math.round(est / hours * 100) : 0, adhocPct: hours ? Math.round(adhoc / hours * 100) : 0 };
}

// Điều kiện khối lượng của mức "Xuất sắc" trong 1 kỳ: giờ của việc ĐÃ HOÀN THÀNH so với tổng định mức các tháng được chấm.
// Chỉ CẢNH BÁO (chạy thử), không đổi xếp loại. minPct = 0 → tắt.
export function excellentHoursCheck(months, minPct) {
  const hours = months.reduce((s, m) => s + m.hours, 0), norm = months.reduce((s, m) => s + m.norm, 0);
  if (!(minPct > 0) || !(norm > 0)) return null;
  const pct = Math.round(hours / norm * 100);
  const estimatedPct = hours ? Math.round(months.reduce((s, m) => s + m.hours * m.estimatedPct, 0) / hours) : 0;
  return { pct, ok: pct >= minPct, minPct, estimatedPct };
}
