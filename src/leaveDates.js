// LỊCH NGHỈ THEO NGÀY của từng người (app_config key = "leave_dates") — hàm thuần, có test.
//   [{ id, eid, from: "YYYY-MM-DD", to, kind: "phep" | "ngoai", by }]
//   phep  = phép năm (định mức 1888 giờ đã trừ); ngoai = ốm, thai sản, không lương, đi học (trừ tiếp vào định mức giờ của tháng)
// Trong ngày nghỉ: việc hằng ngày không được tạo, việc định kỳ khác không đến hạn.
import { isOffDay } from "./stepTasks.js";

export const LEAVE_KINDS = { phep: "Phép năm", ngoai: "Nghỉ ngoài phép (ốm, thai sản, không lương, đi học)" };
const DAY = 86400000, ms = s => Date.parse(s + "T00:00:00Z");
const isYmd = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "") && !Number.isNaN(ms(s));
export const leaveProblem = l => {
  if (!l?.eid) return "Chọn người nghỉ";
  if (!isYmd(l.from) || !isYmd(l.to)) return "Chọn đủ ngày bắt đầu và ngày kết thúc";
  if (l.to < l.from) return "Ngày kết thúc phải từ ngày bắt đầu trở đi";
  return (ms(l.to) - ms(l.from)) / DAY > 366 ? "Mỗi đợt nghỉ không quá 1 năm" : "";
};
export const isOnLeave = (list, eid, ymd) => (Array.isArray(list) ? list : []).some(l => l.eid === eid && l.from <= ymd && ymd <= l.to);
// Số NGÀY LÀM VIỆC nghỉ ngoài phép: { "YYYY-MM": { eid: số ngày } }. Hai đợt chồng nhau chỉ tính một lần.
export function leaveByMonth(list, holidays = []) {
  const out = {}, seen = new Set();
  for (const l of Array.isArray(list) ? list : []) {
    if (l.kind !== "ngoai" || leaveProblem(l)) continue;
    for (let t = ms(l.from); t <= ms(l.to); t += DAY) {
      const d = new Date(t).toISOString().slice(0, 10), k = `${l.eid}|${d}`;
      if (seen.has(k) || isOffDay(d, holidays)) continue;
      seen.add(k); const m = (out[d.slice(0, 7)] ||= {}); m[l.eid] = (m[l.eid] || 0) + 1;
    }
  }
  return out;
}
// Ngày nghỉ của tháng = số lớn hơn giữa số nhập tay và số tính từ lịch nghỉ.
export function mergeLeave(manual, auto) {
  const out = {};
  for (const src of [manual || {}, auto || {}]) for (const [ym, m] of Object.entries(src)) for (const [eid, n] of Object.entries(m || {})) { const o = (out[ym] ||= {}); o[eid] = Math.max(o[eid] || 0, Number(n) || 0); }
  return out;
}
// Việc hằng ngày đã lỡ sinh ra / đến hạn trong ngày nghỉ mà chưa xong: để miễn tính quá hạn. tasks đã gắn is_daily.
export const dailyInLeave = (tasks, l) => (tasks || []).filter(t => t.eid === l.eid && t.is_daily && !t.deleted && !t.completed && !t.completion_requested && !t.late_excused
  && [String(t.created || "").slice(0, 10), t.deadline].some(d => d && d >= l.from && d <= l.to));
