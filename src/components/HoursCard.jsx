import { HOURS_LEVEL } from "../hoursScore";
const vn = x => String(Math.round(x * 10) / 10).replace(".", ",");

// Câu giải thích + việc cần làm tiếp theo của chính nhân viên
const hoursAdvice = i => {
  if (i.level === "enough") return i.target > 0 ? "Bạn đã đủ giờ chuẩn của tháng." : "Tháng này bạn nghỉ, không phải đạt giờ chuẩn.";
  if (i.past) return i.needMore > 0 ? `Tháng này bạn chưa được giao đủ việc (thiếu ${vn(i.needMore)} giờ).` : `Còn ${vn(i.doing)} giờ việc được giao chưa hoàn thành.`;
  const a = [];
  if (i.doing > 0) a.push(`Còn ${vn(i.doing)} giờ việc được giao chưa xong: hoàn thành và gửi duyệt đúng hạn.`);
  if (i.needMore > 0) a.push(`Việc được giao còn thiếu ${vn(i.needMore)} giờ so với giờ chuẩn: ${i.underAssigned ? "nên trao đổi với Trưởng phòng để nhận thêm việc." : "có thể được bù bằng việc phát sinh từ nay tới cuối tháng."}`);
  return a.join(" ");
};

// Thẻ GIỜ CÔNG của chính người đang xem (chạy thử, chưa dùng để xếp loại). info lấy từ myHoursOf trong App.jsx.
export default function HoursCard({ info, title, style }) {
  if (!info) return null;
  const [label, col, bg] = HOURS_LEVEL[info.level], w = Math.min(100, info.pct);
  return (
    <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #e5e7eb", padding: 16, ...style }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
        <span style={{ fontSize: 12.5, color: "#6b7280", fontWeight: 600 }}>⏱ {title}</span>
        <span style={{ background: bg, color: col, fontSize: 12, padding: "2px 9px", borderRadius: 8, fontWeight: 600 }}>{label}</span>
        <span style={{ fontSize: 11.5, color: "#6b7280" }}>🧪 chạy thử, chưa dùng để xếp loại</span>
      </div>
      <div style={{ fontSize: 14, color: "#111827" }}><b style={{ fontSize: 24 }}>{vn(info.done)}</b> / {vn(info.target)} giờ ({info.pct}%) · được giao {vn(info.assigned)} giờ{info.waiting > 0 ? ` · ${vn(info.waiting)} giờ chờ duyệt` : ""}</div>
      <div role="progressbar" aria-label="Giờ hoàn thành so với giờ chuẩn" aria-valuenow={w} aria-valuemin={0} aria-valuemax={100} style={{ position: "relative", height: 10, background: "#eef2f7", borderRadius: 6, margin: "8px 0", overflow: "hidden" }}>
        <div style={{ width: `${w}%`, height: "100%", background: col }} />
        {info.pace > 0 && info.pace < 1 && <div title="Mức cần đạt tới hôm nay" style={{ position: "absolute", left: `${info.pace * 100}%`, top: 0, width: 2, height: "100%", background: "#111827" }} />}
      </div>
      {info.pace > 0 && info.pace < 1 && <div style={{ fontSize: 11.5, color: "#6b7280" }}>Vạch đen: mức cần đạt tới hôm nay ({vn(info.target * info.pace)} giờ)</div>}
      <div style={{ fontSize: 12.5, color: "#374151", marginTop: 4, lineHeight: 1.5 }}>{hoursAdvice(info)}</div>
      {(info.trial != null || info.estimatedPct > 30) && <div style={{ fontSize: 11.5, color: "#6b7280", marginTop: 4 }}>{info.trial != null && <>Điểm theo giờ (tham khảo): <b>{info.trial}</b>{info.official != null ? ` · điểm hiện hành: ${info.official}` : ""}. </>}{info.estimatedPct > 30 && `${info.estimatedPct}% số giờ là ước tính vì mã KPI chưa có giờ thật.`}</div>}
    </div>
  );
}
