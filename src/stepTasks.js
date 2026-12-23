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
