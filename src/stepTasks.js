// Quy BƯỚC của "Nhiệm vụ ngân sách" và "Nhiệm vụ khác" thành việc để chấm KPI. Hàm thuần, có test.
//  • Bước đã duyệt → hoàn thành (trễ nếu ngày YÊU CẦU duyệt sau hạn; không có thì lấy ngày duyệt).
//  • Bước ĐÃ QUÁ HẠN mà chưa xong → quá hạn. Chỉ tính bước đang tới lượt (các bước trước đã xong/bỏ qua),
//    để người chủ trì bước sau không bị trừ vì bước trước chậm. Bước chờ duyệt chưa tính.
const midnight = v => { const d = new Date(v); if (isNaN(d)) return null; d.setHours(0, 0, 0, 0); return d; };
const parseVN = v => { const [d, m, y] = String(v || "").split("/").map(Number); return d && m && y ? new Date(y, m - 1, d) : null; };

export const isStepDoneLate = (s, deadline) => {
  const dl = deadline && midnight(deadline), fin = parseVN(s.requested_at) || parseVN(s.quality_at || s.approved_at);
  return !!dl && !!fin && fin > dl;
};

// Trả về "completed" | "completed_late" | "overdue" | null (chưa tính điểm). closed = nhiệm vụ/dự án đã "Kết thúc".
export function stepStatus(steps, idx, deadline, today, closed = false) {
  const s = steps[idx];
  if (s.status === "done") return isStepDoneLate(s, deadline) ? "completed_late" : "completed";
  if (closed || s.status === "skipped" || s.status === "pending_approval") return null;
  const dl = deadline && midnight(deadline);
  if (!dl || dl >= midnight(today)) return null;
  return steps.slice(0, idx).every(x => x.status === "done" || x.status === "skipped") ? "overdue" : null;
}

// ── TRẢ LẠI LÀM TIẾP ──
// Ngày nghỉ = T7/CN hoặc ngày lễ. ymd = "YYYY-MM-DD".
const toYMD = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const isOffDay = (ymd, holidays = []) => [0, 6].includes(midnight(ymd).getDay()) || (holidays || []).includes(ymd);
// Hạn mới khi yêu cầu hoàn thành bị TRẢ LẠI: cộng bù số ngày nằm chờ duyệt, để người làm không bị tính trễ vì duyệt chậm.
// Nếu đã gửi ĐÚNG HẠN thì còn ít nhất tới hết ngày làm việc kế tiếp. requestedAt = Date hoặc "d/m/yyyy".
export function deadlineAfterReject(deadline, requestedAt, now = new Date(), holidays = []) {
  const dl = deadline && midnight(deadline);
  const req0 = requestedAt instanceof Date ? requestedAt : parseVN(requestedAt);
  if (!dl || !req0) return deadline;
  const req = midnight(req0), t = midnight(now);
  const waited = Math.max(0, Math.round((t - req) / 86400000));
  let nd = new Date(dl); nd.setDate(nd.getDate() + waited);
  if (req <= dl) {
    const next = new Date(t); next.setDate(next.getDate() + 1);
    if (nd < next) nd = next;
    if (nd > dl) while (isOffDay(toYMD(nd), holidays)) nd.setDate(nd.getDate() + 1);
  }
  return nd > dl ? toYMD(nd) : deadline;
}
// Bước sau khi bị trả lại: tính 1 lần làm lại, ghi lý do, bù hạn. dateKey = "deadline" (việc khác) | "end" (dự án).
export const rejectedStep = (s, dateKey, { reason, by, now = new Date(), holidays = [] }) => ({
  ...s, status: "doing", rework_count: (s.rework_count || 0) + 1, reject_note: reason, rejected_by: by, rejected_at: now.toLocaleDateString("vi-VN"),
  ...(s[dateKey] ? { [dateKey]: deadlineAfterReject(s[dateKey], s.requested_at, now, holidays) } : {}),
});
// Người chủ trì KHÔNG tự đổi hạn / người chủ trì của bước mình khi bước đã có hạn (Ban Giám đốc đổi được).
export const isOwnStepLocked = (s, dateKey, myEid, top) => !top && !!myEid && s?.lead_eid === myEid && !!s?.[dateKey];
// Bước đã vào điểm KPI (xong hoặc quá hạn) → chỉ Ban Giám đốc được xóa; người chủ trì không tự bỏ qua bước đã quá hạn.
export const isStepScored = (steps, idx, dateKey, today, closed) => stepStatus(steps, idx, steps[idx]?.[dateKey], today, closed) !== null;
export const hasScoredStep = (steps, dateKey, today) => (steps || []).some((_, i) => isStepScored(steps, i, dateKey, today));
// "Kết thúc" làm bước quá hạn không còn bị tính → còn bước quá hạn thì chỉ Ban Giám đốc được kết thúc.
export const hasOverdueStep = (steps, dateKey, today) => (steps || []).some((s, i) => stepStatus(steps, i, s[dateKey], today) === "overdue");
