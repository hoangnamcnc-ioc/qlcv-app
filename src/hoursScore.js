// ĐIỂM THEO GIỜ — CHẠY THỬ, chưa dùng để xếp loại hay chốt sổ. Hàm thuần, có test.
//   Giờ chuẩn = định mức tháng × mốc % (mặc định 80% ≈ 126 giờ, lãnh đạo đã thống nhất).
//   Nhân viên:    tiêu chí chung + điểm nhiệm vụ × 70% × (giờ hoàn thành ÷ giờ ĐƯỢC GIAO, tính tới giờ chuẩn). Thiếu giờ vì không được giao thì KHÔNG bị trừ,
//                 nhưng chưa đủ giờ chuẩn thì chưa xét Xuất sắc.
//   Trưởng phòng: kết quả cả phòng × mức giao đủ việc cho nhân viên × duyệt đúng hạn (phần thiếu việc do Trưởng phòng chịu).
//   Phó phòng:    kết quả phần việc mình phụ trách (làm, giao, nghiệm thu) × duyệt đúng hạn.
//   Ban Giám đốc: 80% kết quả các phòng phụ trách + 20% tỷ lệ nhân viên đủ giờ, × duyệt đúng hạn.
//   Ca trực đã trả tiền hoặc nghỉ bù không tính vào KPI (lãnh đạo đã thống nhất).
import { isOffDay } from "./stepTasks.js";
export const DEFAULT_TARGET_PCT = 80;
export const TARGET_CHOICES = [60, 70, 80, 90, 100];
export const SLOW_MAX_CUT = 0.1;  // duyệt chậm toàn bộ → trừ tối đa 10% phần điểm nhiệm vụ
export const EXEC_HOURS_SHARE = 0.2;
const clamp01 = x => Math.max(0, Math.min(1, x)), r1 = x => Math.round(x * 10) / 10;
export const targetHours = (norm, pct = DEFAULT_TARGET_PCT) => Math.max(0, Number(norm) || 0) * pct / 100;
// Nghỉ cả tháng (giờ chuẩn = 0) → coi như đủ, không phạt.
export const fillRatio = (hours, target) => (target > 0 ? clamp01((Number(hours) || 0) / target) : 1);
export function hoursAdjusted(breakdown, ratio) {
  if (!breakdown || breakdown.evalPct == null) return null;
  const { common, evalPct, evalWeight = 70 } = breakdown;
  return Math.max(0, Math.min(100, Math.round(common == null ? evalPct * ratio : common + evalPct * ratio * evalWeight / 100)));
}
const DAY = 86400000, ms = s => Date.parse(s + "T00:00:00Z"), isYmd = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "") && !Number.isNaN(ms(s));
// Chia một việc theo ngày làm việc của từng tháng: { "YYYY-MM": phần } cộng lại = 1. Không rõ ngày bắt đầu → dồn vào tháng của ngày kết thúc.
export function monthShares(from, to, holidays = []) {
  if (!isYmd(to)) return {};
  const end = to.slice(0, 7);
  if (!isYmd(from) || from >= to || from.slice(0, 7) === end || (ms(to) - ms(from)) / DAY > 1100) return { [end]: 1 };
  const n = {}; let sum = 0;
  for (let t = ms(from); t <= ms(to); t += DAY) { const d = new Date(t).toISOString().slice(0, 10); if (isOffDay(d, holidays)) continue; n[d.slice(0, 7)] = (n[d.slice(0, 7)] || 0) + 1; sum++; }
  return sum ? Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v / sum])) : { [end]: 1 };
}
// items: [{ hours, estimated, from, deadline, finished (ngày xong hoặc null), done, waiting (đã gửi, chờ duyệt), progress }] → giờ của tháng ym.
// Việc chưa đến hạn mà kéo sang tháng sau: ghi nhận theo % tiến độ, tính dồn từ tháng đầu. Đã gửi mà lãnh đạo chưa duyệt: coi như đã làm xong.
export function spreadHours(items, ym, holidays = []) {
  let assigned = 0, done = 0, est = 0, multi = 0, waiting = 0;
  for (const t of items) {
    const s = monthShares(t.from, (t.done && t.finished) || t.deadline, holidays), part = s[ym];
    if (!part) continue;
    const keys = Object.keys(s); if (keys.length > 1 && t.hours > 0) multi++;
    const before = keys.filter(k => k < ym).reduce((a, k) => a + s[k], 0);
    const cum = t.done || t.waiting ? 1 : t.deadline.slice(0, 7) > ym ? clamp01((Number(t.progress) || 0) / 100) : 0;
    const d = t.hours * Math.max(0, Math.min(part, cum - before));
    assigned += t.hours * part; done += d; if (t.estimated) est += d; if (t.waiting) waiting += d;
  }
  return { assigned: r1(assigned), done: r1(done), waiting: r1(waiting), estimatedPct: done ? Math.round(est / done * 100) : 0, multi };
}
// Vì sao thiếu giờ: "assign" = chưa được giao đủ · "finish" = giao đủ nhưng chưa hoàn thành đủ · "both" = chưa được giao đủ và phần được giao cũng chưa xong · "" = đủ giờ
export const shortCause = (assigned, done, target) => (done >= target ? "" : assigned >= target ? "finish" : done >= assigned ? "assign" : "both");
export function staffTrial(perf, h, norm, pct) {
  const target = r1(targetHours(norm, pct)), own = Math.min(target, h.assigned), enough = h.done >= target;
  return { target, assigned: h.assigned, done: h.done, multi: h.multi, estimatedPct: h.estimatedPct, enough, ratio: own > 0 ? fillRatio(h.done, own) : 1, fill: fillRatio(h.done, target), assignRatio: fillRatio(h.assigned, target),
    cause: shortCause(h.assigned, h.done, target), official: perf?.breakdown ? perf.perfScore : null, trial: hoursAdjusted(perf?.breakdown, own > 0 ? fillRatio(h.done, own) : 1),
    // Đủ giờ chuẩn thì được xếp hạng, dù chưa đủ số việc tối thiểu
    eligible: !!perf?.breakdown && (!!perf.eligible || enough), byHours: !!perf?.breakdown && !perf.eligible && enough };
}
export const approvalFactor = a => (a?.total > 0 ? 1 - SLOW_MAX_CUT * clamp01(a.slow / a.total) : 1);
const avg = l => (l.length ? l.reduce((s, x) => s + x, 0) / l.length : null);
export function managerTrial(perf, staffRows, approval, isHead = true) {
  const ratio = isHead ? avg(staffRows.map(r => r.assignRatio)) ?? 1 : 1;
  return { ratio, approval, enough: staffRows.filter(r => r.assignRatio >= 1).length, staff: staffRows.length, trial: hoursAdjusted(perf?.breakdown, ratio * approvalFactor(approval)) };
}
// depts: [{ evalPct (kết quả phòng, null nếu chưa có), staff: [dòng nhân viên] }]
export function execTrial(depts, approval, common = null, evalWeight = 70) {
  const result = avg(depts.map(d => d.evalPct).filter(x => x != null)), staff = depts.flatMap(d => d.staff), enough = staff.filter(r => r.enough).length;
  const evalPct = result == null ? null : staff.length ? result * (1 - EXEC_HOURS_SHARE) + enough / staff.length * 100 * EXEC_HOURS_SHARE : result;
  return { result: result == null ? null : Math.round(result), enough, staff: staff.length, approval, provisional: common == null, trial: hoursAdjusted({ evalPct, common, evalWeight }, approvalFactor(approval)) };
}

// ── MỨC ĐẠT GIỜ CÔNG so với phần tháng đã qua (để nhắc sớm, không báo đỏ oan giữa tháng) ──
// Phần tháng đã qua = số ngày làm việc trước hôm nay ÷ số ngày làm việc của tháng. Tháng cũ = 1, tháng sau = 0.
export function monthPace(ym, todayYmd, holidays = []) {
  if (ym < todayYmd.slice(0, 7)) return 1;
  if (ym > todayYmd.slice(0, 7)) return 0;
  let all = 0, past = 0;
  for (let t = ms(ym + "-01"); ; t += DAY) { const d = new Date(t).toISOString().slice(0, 10); if (d.slice(0, 7) !== ym) break; if (isOffDay(d, holidays)) continue; all++; if (d < todayYmd) past++; }
  return all ? past / all : 1;
}
export const HOURS_LEVEL = { enough: ["Đã đủ giờ", "#15803d", "#dcfce7"], early: ["Mới đầu tháng", "#4b5563", "#f3f4f6"], on: ["Đúng tiến độ", "#15803d", "#dcfce7"], slow: ["Hơi chậm", "#92400e", "#fef3c7"], short: ["Thiếu giờ", "#b91c1c", "#fee2e2"] };
export const EARLY_PACE = 0.25; // chưa qua 1/4 tháng thì chưa đánh giá
// h = { assigned, done }; target = giờ chuẩn của tháng. underAssigned: giờ được giao chưa bằng phần tháng đã qua.
export function hoursStatus(h, target, pace) {
  const due = target * pace, left = r1(Math.max(0, target - h.done));
  const level = h.done >= target ? "enough" : pace < EARLY_PACE ? "early" : pace >= 1 ? "short" : h.done >= due * 0.9 ? "on" : h.done >= due * 0.6 ? "slow" : "short";
  return { level, left, doing: r1(Math.max(0, h.assigned - h.done)), needMore: r1(Math.max(0, target - h.assigned)), pct: target > 0 ? Math.round(h.done / target * 100) : 100, underAssigned: pace >= EARLY_PACE && h.assigned < Math.min(target, due) };
}
// Nhắc nhân viên từ ngày 15 và từ ngày 25: trả về mốc đang có hiệu lực (0 = chưa tới lúc nhắc).
export const remindMark = (day, level) => (["slow", "short"].includes(level) ? (day >= 25 ? 25 : day >= 15 ? 15 : 0) : 0);
