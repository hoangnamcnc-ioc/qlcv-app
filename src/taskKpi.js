// KHỐI LƯỢNG CỦA MỘT VIỆC: số lượng, giờ + độ khó cho việc chưa có mã, tỷ lệ của người phối hợp — hàm thuần, có test.
import { STANDARD_POINT } from "./kpiFramework.js";
import { canJudge, isTop } from "./approvalRules.js";
import { ASSUMED_DIFFICULTY } from "./workHours.js";

export const HOUR_LEVELS = [0.5, 1, 2, 4, 8, 16, 24, 40];
export const DIFF_LEVELS = [[2, "Thông thường, có mẫu"], [2.5, "Cần chuyên môn, phối hợp"], [3, "Phức tạp, rủi ro cao"]];
export const DEPT_MAX_HOURS = 16; // tổng giờ lãnh đạo phòng được chốt; trên mức này do Ban Giám đốc
export const ADHOC_WARN_PCT = 30; // việc đột xuất vượt tỷ lệ giờ này trong tháng thì cảnh báo
export const REPEAT_WARN = 3;     // việc chưa có mã lặp lại từ số lần này thì nhắc lập mã
export const MIN_MAIN_PCT = 10;   // người thực hiện chính giữ ít nhất
export const KPI_KEYS = ["catalog_code", "catalog_group", "adhoc", "weight", "qty", "est_hours", "est_difficulty", "kpi_reason", "kpi_set_by", "kpi_set_at"];

const r1 = x => Math.round(x * 10) / 10, r2 = x => Math.round(x * 100) / 100;
export const vnNum = x => String(r2(Number(x) || 0)).replace(".", ",");
export const qtyOf = t => { const n = Number(t?.qty); return n > 0 ? n : 1; };
export const estCoef = (hours, diff) => (Number(hours) > 0 && Number(diff) > 0 ? Math.max(0.1, r1(hours * diff / STANDARD_POINT)) : 0);
export const hasEst = t => !t?.catalog_code && Number(t?.est_hours) > 0 && Number(t?.est_difficulty) > 0;
export const isEstSettled = t => hasEst(t) && !!t.kpi_set_by;
export const estTotalHours = t => (hasEst(t) ? Number(t.est_hours) * qtyOf(t) : 0);
// Ai được chốt giờ và độ khó: cấp trên của người thực hiện; tổng giờ lớn thì Ban Giám đốc. Không ai tự chốt cho mình.
export const canSettle = (user, assignee, t) => !!user && user.role !== "staff" && canJudge(user, assignee) && (isTop(user) || estTotalHours(t) <= DEPT_MAX_HOURS);

// Giờ và hệ số để hiển thị ngay trong form. item = sản phẩm trong Bảng KPI (nếu đã chọn).
export const taskPreview = (d, item) => {
  const qty = qtyOf(d);
  if (d.catalog_code) {
    const coef = Number(item?.coef ?? d.weight) || 0, h = Number(item?.hours) || 0;
    const unit = h || coef * STANDARD_POINT / ASSUMED_DIFFICULTY;
    return { qty, unitHours: r2(unit), unitCoef: coef, hours: r2(unit * qty), coef: r2(coef * qty), estimated: !h };
  }
  if (!hasEst(d)) return null;
  const c = estCoef(d.est_hours, d.est_difficulty);
  return { qty, unitHours: Number(d.est_hours), unitCoef: c, hours: r2(d.est_hours * qty), coef: r2(c * qty), estimated: false };
};
// Thiếu gì thì trả câu nhắc, đủ thì trả "".
export const kpiProblem = d => {
  const q = d.qty === "" || d.qty == null ? 1 : Number(d.qty);
  if (!Number.isInteger(q) || q < 1 || q > 1000) return "Số lượng phải là số nguyên từ 1 đến 1000";
  if (d.catalog_code) return "";
  if (!hasEst(d)) return "Chọn sản phẩm trong Bảng KPI, hoặc chọn mức giờ và độ khó nếu Bảng KPI chưa có";
  if (String(d.kpi_reason || "").trim().length < 10) return "Ghi lý do phát sinh và sản phẩm đầu ra (ít nhất 10 ký tự)";
  return "";
};
// Chuẩn hóa các trường KPI trước khi lưu: có mã thì bỏ giờ tạm; việc chưa có mã chỉ được chốt khi người lưu đủ quyền.
export const stampKpi = (d, user, assignee, now) => {
  const base = { ...d, qty: qtyOf(d), catalog_group: null };
  if (d.catalog_code) return { ...base, est_hours: null, est_difficulty: null, kpi_reason: null, kpi_set_by: null, kpi_set_at: null };
  const ok = canSettle(user, assignee, d);
  return { ...base, weight: estCoef(d.est_hours, d.est_difficulty), est_hours: Number(d.est_hours), est_difficulty: Number(d.est_difficulty), kpi_reason: String(d.kpi_reason || "").trim(), kpi_set_by: ok ? user.full_name : null, kpi_set_at: ok ? now : null };
};
export const pickKpi = d => Object.fromEntries(KPI_KEYS.filter(k => k in d).map(k => [k, d[k]]));
const VAL = ["catalog_code", "est_hours", "est_difficulty"];
export const kpiChanged = (a, b) => qtyOf(a) !== qtyOf(b) || VAL.some(k => String(a?.[k] ?? "") !== String(b?.[k] ?? ""));
export const kpiText = t => {
  const q = qtyOf(t), sl = q > 1 ? ` × ${q}` : "";
  return t.catalog_code ? `${t.catalog_code}${sl}` : hasEst(t) ? `${vnNum(t.est_hours)} giờ, độ khó ${vnNum(t.est_difficulty)}${sl}` : "chưa có";
};

// ── Tỷ lệ người phối hợp: cả nhóm chia nhau 100% ──
const parse = (v, d) => { if (v && typeof v === "object") return v; try { return JSON.parse(v || "") ?? d; } catch { return d; } };
export const sharesOf = t => { const s = parse(t?.collab_shares, null); return s && !Array.isArray(s) && typeof s === "object" ? s : null; };
export const defaultShare = n => Math.max(1, Math.min(40, Math.floor(40 / Math.max(1, n) / 5) * 5 || Math.floor(40 / n)));
const collabs = t => parse(t?.collab_eids, []);
export const collabPct = (t, eid) => { const s = sharesOf(t); return s ? Math.max(0, Math.min(100, Number(s[eid]) || 0)) : 50; };
export const mainPct = t => { const s = sharesOf(t), ids = collabs(t).filter(i => i !== t.eid); return s && ids.length ? Math.max(0, 100 - ids.reduce((a, i) => a + collabPct(t, i), 0)) : 100; };
export const shareProblem = t => {
  const s = sharesOf(t), ids = collabs(t).filter(i => i !== t.eid);
  if (!s || !ids.length) return "";
  if (ids.some(i => !(Number(s[i]) >= 1))) return "Nhập phần trăm cho từng người phối hợp (ít nhất 1%)";
  return mainPct(t) < MIN_MAIN_PCT ? `Người thực hiện chính phải còn ít nhất ${MIN_MAIN_PCT}%: giảm phần của người phối hợp` : "";
};
// Danh sách phối hợp đổi: giữ tỷ lệ người cũ, thêm người mới. Việc cũ đang tính kiểu ½ thì giữ nguyên kiểu cũ (trả null).
export const reshare = (t, nextIds) => {
  const old = sharesOf(t), prev = collabs(t);
  if (!old && prev.length) return null;
  if (!nextIds.length) return null;
  const allDefault = !old || prev.every(i => Number(old[i]) === defaultShare(prev.length));
  const d = defaultShare(nextIds.length), used = nextIds.reduce((a, i) => a + (Number(old?.[i]) || 0), 0);
  return JSON.stringify(Object.fromEntries(nextIds.map(i => [i, !allDefault && Number(old?.[i]) > 0 ? Number(old[i]) : allDefault ? d : Math.max(1, Math.min(d, 100 - MIN_MAIN_PCT - used))])));
};
// Phần của người thực hiện chính khi tính điểm và giờ cá nhân.
export const ownPart = t => { const p = mainPct(t); return p === 100 ? t : { ...t, weight: (Number(t.weight) || 0) * p / 100, share: p / 100 }; };
