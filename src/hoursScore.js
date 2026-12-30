// ĐIỂM THEO GIỜ — CHẠY THỬ, chưa dùng để xếp loại hay chốt sổ. Hàm thuần, có test.
//   Điểm = tiêu chí chung + điểm nhiệm vụ × 70% × min(1, giờ hoàn thành ÷ giờ chuẩn);  giờ chuẩn = định mức tháng × mốc % (mặc định 80% ≈ 126 giờ)
//   Trưởng/Phó phòng: điểm nhiệm vụ của phòng × mức GIAO ĐỦ VIỆC bình quân của nhân viên trong phòng (thiếu giờ vì không được giao là trách nhiệm lãnh đạo).
export const DEFAULT_TARGET_PCT = 80;
export const TARGET_CHOICES = [60, 70, 80, 90, 100];
const clamp01 = x => Math.max(0, Math.min(1, x));
export const targetHours = (norm, pct = DEFAULT_TARGET_PCT) => Math.max(0, Number(norm) || 0) * pct / 100;
// Nghỉ cả tháng (giờ chuẩn = 0) → coi như đủ, không phạt.
export const fillRatio = (hours, target) => (target > 0 ? clamp01((Number(hours) || 0) / target) : 1);
export function hoursAdjusted(breakdown, ratio) {
  if (!breakdown || breakdown.evalPct == null) return null;
  const { common, evalPct, evalWeight = 70 } = breakdown;
  return Math.max(0, Math.min(100, Math.round(common == null ? evalPct * ratio : common + evalPct * ratio * evalWeight / 100)));
}
// Vì sao thiếu giờ: "assign" = chưa được giao đủ · "finish" = giao đủ nhưng chưa hoàn thành đủ · "" = đủ giờ
export const shortCause = (assigned, done, target) => (done >= target ? "" : assigned < target ? "assign" : "finish");
// 1 nhân viên. all / done = kết quả hoursInfo cho mọi việc có hạn trong tháng / chỉ việc đã hoàn thành.
export function staffTrial(perf, all, done, pct) {
  const target = targetHours(all.norm, pct), ratio = fillRatio(done.hours, target);
  return { target: Math.round(target * 10) / 10, assigned: all.hours, done: done.hours, ratio, assignRatio: fillRatio(all.hours, target), estimatedPct: done.estimatedPct,
    cause: shortCause(all.hours, done.hours, target), official: perf?.breakdown ? perf.perfScore : null, trial: hoursAdjusted(perf?.breakdown, ratio) };
}
export function managerTrial(perf, staffRows) {
  const ratio = staffRows.length ? staffRows.reduce((s, r) => s + r.assignRatio, 0) / staffRows.length : 1;
  return { ratio, enough: staffRows.filter(r => r.assignRatio >= 1).length, staff: staffRows.length, official: perf?.breakdown ? perf.perfScore : null, trial: hoursAdjusted(perf?.breakdown, ratio) };
}
