import React, { useState, useMemo } from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { DEPTS, DEPT_COLOR, deptLabel, VI_MONTHS, RATING, GRADING_START, GRADE_MINS, inGradingScope } from "../constants";
import { isCompletedStatus, parseNowStr, fmtDate } from "../helpers";
import { ViDate } from "./ViDate";
import { askConfirm } from "../dialog";
import { excellentHoursCheck } from "../workHours";
const RATING_KEYS = ["xuat_sac", "tot", "tb", "kem"];

// ── Ngưỡng xếp loại quý/năm (điểm trung bình các tháng đủ điều kiện) ──
// Ngưỡng tham khảo, thống nhất với thang màu điểm đang dùng trong Báo cáo; có thể điều chỉnh theo quy chế cơ quan.
const GRADES = [
  { min: 90, label: "Hoàn thành xuất sắc", col: "#15803d", bg: "#dcfce7" },
  { min: 70, label: "Hoàn thành tốt", col: "#1d4ed8", bg: "#dbeafe" },
  { min: 50, label: "Hoàn thành", col: "#92400e", bg: "#fef9c3" },
  { min: 0, label: "Không hoàn thành", col: "#b91c1c", bg: "#fee2e2" },
];
const gradeMin = g => (g.min === 90 ? GRADE_MINS.excellent : g.min === 70 ? GRADE_MINS.good : g.min === 50 ? GRADE_MINS.pass : g.min);
const gradeOf = (score) => GRADES.find(g => score >= gradeMin(g));

// ═════════ TAB "XẾP LOẠI" — sổ điểm đã chốt theo tháng + phiếu xếp loại quý/năm ═════════
export function GradingTab({ isMobile, inp, monthlyScores, snapshotMonth, syncManagerSnapshots, currentUser, hoursInfo, kpiLeave = {}, kpiGlobal, leftEids = [], empNow = {} }) {
  const now = new Date();
  const [gYear, setGYear] = useState(now.getFullYear());
  const [gPeriod, setGPeriod] = useState("year"); // "q1".."q4" | "year"
  const [snapMonth, setSnapMonth] = useState(now.getMonth() === 0 ? 12 : now.getMonth()); // mặc định: tháng trước (1-12)
  const [snapYear, setSnapYear] = useState(now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear());
  const [snapping, setSnapping] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const doSyncMgr = async () => { if (!syncManagerSnapshots) return; if (!await askConfirm("Cập nhật lại điểm ĐIỀU HÀNH (Trưởng/Phó phòng) cho tất cả các tháng đã chốt theo công thức mới?\n\nĐiểm nhân viên đã chốt được GIỮ NGUYÊN.")) return; setSyncing(true); await syncManagerSnapshots(); setSyncing(false); };
  // Chốt sổ điểm (ghi dữ liệu) chỉ dành cho BGĐ/Admin — mọi vai trò xem được bảng nhưng không tự chốt.
  const canFinalize = ["admin", "director"].includes(currentUser?.role);

  // Chỉ tính các tháng từ mốc bắt đầu xếp loại (GRADING_START = T7/2026); tháng thử nghiệm trước đó bị loại.
  const periodMonths = useMemo(() => (gPeriod === "year" ? [1,2,3,4,5,6,7,8,9,10,11,12] : (() => { const q = Number(gPeriod[1]); return [q*3-2, q*3-1, q*3]; })()).filter(m => inGradingScope(gYear, m)), [gPeriod, gYear]);
  const periodLabel = gPeriod === "year" ? `năm ${gYear}` : `quý ${gPeriod[1]}/${gYear}`;

  // Gom sổ điểm theo nhân viên trong kỳ đã chọn — dùng tên/phòng lưu tại thời điểm chốt
  const rows = useMemo(() => {
    const byEid = new Map();
    for (const r of monthlyScores) {
      if (r.year !== gYear || !periodMonths.includes(r.month)) continue;
      if (leftEids.includes(r.eid)) continue; // người đã nghỉ việc không đưa vào phiếu xếp loại
      let e = byEid.get(r.eid);
      if (!e) { const cur = empNow[r.eid]; e = { eid: r.eid, name: cur?.name || r.name, dept: cur?.dept || r.dept, is_manager: false, months: {} }; byEid.set(r.eid, e); }
      // Phòng & chức danh lấy theo HIỆN TẠI (người chuyển phòng/đổi chức vụ hiển thị đúng)
      if (empNow[r.eid] ? empNow[r.eid].isMgr : r.is_manager) e.is_manager = true;
      e.months[r.month] = r;
    }
    return [...byEid.values()].map(e => {
      const scored = periodMonths.map(m => e.months[m]).filter(r => r && r.eligible && r.score !== null);
      const avg = scored.length ? Math.round(scored.reduce((s, r) => s + r.score, 0) / scored.length) : null;
      // Điều kiện giờ công cho mức Xuất sắc (chỉ cảnh báo; không áp cho điểm điều hành của Trưởng/Phó phòng)
      let hoursCheck = null;
      if (hoursInfo && !e.is_manager && avg !== null && avg >= GRADE_MINS.excellent) {
        const months = scored.map(r => hoursInfo(e.eid, gYear, r.month - 1, "completed", kpiGlobal?.annualHours || 1888, kpiLeave[`${gYear}-${String(r.month).padStart(2, "0")}`]?.[e.eid] || 0));
        hoursCheck = excellentHoursCheck(months, kpiGlobal?.excellentHoursPct ?? 80);
      }
      return { ...e, avg, eligibleMonths: scored.length, grade: avg !== null ? gradeOf(avg) : null, hoursCheck };
    }).sort((a, b) => {
      if ((a.avg === null) !== (b.avg === null)) return a.avg === null ? 1 : -1;
      return (b.avg ?? 0) - (a.avg ?? 0);
    });
  }, [monthlyScores, gYear, periodMonths, hoursInfo, kpiLeave, kpiGlobal, leftEids, empNow]);

  const snapshotStatus = useMemo(() => periodMonths.map(m => ({ month: m, count: monthlyScores.filter(r => r.year === gYear && r.month === m).length })), [monthlyScores, gYear, periodMonths]);

  const doSnapshot = async () => { setSnapping(true); await snapshotMonth(snapYear, snapMonth - 1); setSnapping(false); };

  const printSheet = () => {
    const rowsHtml = rows.map((e, i) => `<tr><td style="text-align:center">${i + 1}</td><td>${e.name}${e.is_manager ? " (ĐH)" : ""}</td><td style="text-align:center">${e.dept}</td>${periodMonths.map(m => { const r = e.months[m]; return `<td style="text-align:center">${r ? (r.eligible ? r.score : "KĐK") : "—"}</td>`; }).join("")}<td style="text-align:center;font-weight:700">${e.avg ?? "—"}</td><td style="text-align:center;font-weight:600">${e.grade ? e.grade.label : "Chưa đủ dữ liệu"}</td></tr>`).join("");
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Phiếu xếp loại ${periodLabel}</title><style>body{font-family:"Times New Roman",serif;padding:28px;color:#111}h1{font-size:17px;text-align:center;text-transform:uppercase;margin-bottom:2px}h2{font-size:13px;text-align:center;font-weight:400;color:#444;margin-top:0}table{width:100%;border-collapse:collapse;margin-top:18px;font-size:12.5px}th,td{border:1px solid #333;padding:6px 8px}th{background:#f0f0f0}.sign{display:flex;justify-content:space-between;margin-top:36px;font-size:13px;text-align:center}.sign div{width:45%}.note{font-size:11.5px;color:#555;margin-top:12px;font-style:italic}@media print{button{display:none}}</style></head><body><h1>Phiếu tổng hợp xếp loại hiệu suất công việc</h1><h2>Trung tâm Giám sát, Điều hành Đô thị thông minh tỉnh Đắk Lắk — Kỳ đánh giá: ${periodLabel}</h2><table><thead><tr><th>TT</th><th>Họ và tên</th><th>Phòng</th>${periodMonths.map(m => `<th>T${m}</th>`).join("")}<th>Điểm TB</th><th>Xếp loại</th></tr></thead><tbody>${rowsHtml}</tbody></table><div class="note">Điểm lấy từ sổ điểm đã chốt hàng tháng (KĐK = tháng đó chưa đủ điều kiện chấm điểm, không tính vào trung bình). Ngưỡng xếp loại: ≥${GRADE_MINS.excellent} Hoàn thành xuất sắc · ≥${GRADE_MINS.good} Hoàn thành tốt · ≥${GRADE_MINS.pass} Hoàn thành · &lt;${GRADE_MINS.pass} Không hoàn thành.</div><div class="sign"><div>NGƯỜI LẬP BIỂU<br/><br/><br/><br/>${currentUser?.full_name || ""}</div><div>GIÁM ĐỐC<br/><br/><br/><br/></div></div><script>window.onload=()=>window.print()<\/script></body></html>`;
    const w = window.open("", "_blank"); if (w) { w.document.write(html); w.document.close(); }
  };

  return (<>
    <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #e5e7eb", padding: "12px 16px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <span style={{ fontWeight: 600, fontSize: 14 }}>📑 Xếp loại</span>
      <select value={gPeriod} onChange={e => setGPeriod(e.target.value)} style={{ ...inp, width: "auto", padding: "6px 10px" }}>
        <option value="q1">Quý 1</option><option value="q2">Quý 2</option><option value="q3">Quý 3</option><option value="q4">Quý 4</option><option value="year">Cả năm</option>
      </select>
      <select value={gYear} onChange={e => setGYear(Number(e.target.value))} style={{ ...inp, width: 90, padding: "6px 10px" }}>{[2024,2025,2026,2027].map(y => <option key={y} value={y}>{y}</option>)}</select>
      {rows.length > 0 && <button onClick={printSheet} style={{ padding: "6px 14px", border: "1px solid #fca5a5", borderRadius: 7, background: "#fef2f2", cursor: "pointer", fontSize: 12, color: "#dc2626", fontWeight: 500 }}>🖨 In phiếu xếp loại</button>}
    </div>

    <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #e5e7eb", padding: "12px 16px" }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 8 }}>📌 Tình trạng chốt sổ trong kỳ</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
        {snapshotStatus.map(s => <span key={s.month} style={{ fontSize: 11, padding: "3px 10px", borderRadius: 12, background: s.count ? "#dcfce7" : "#f3f4f6", color: s.count ? "#15803d" : "#9ca3af" }}>T{s.month}: {s.count ? `✓ ${s.count} NV` : "chưa chốt"}</span>)}
      </div>
      {canFinalize ? (
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", borderTop: "1px dashed #e5e7eb", paddingTop: 10 }}>
        <span style={{ fontSize: 12, color: "#6b7280" }}>Chốt sổ / chốt lại:</span>
        <select value={snapMonth} onChange={e => setSnapMonth(Number(e.target.value))} style={{ ...inp, width: "auto", padding: "5px 8px", fontSize: 12 }}>{VI_MONTHS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}</select>
        <select value={snapYear} onChange={e => setSnapYear(Number(e.target.value))} style={{ ...inp, width: 84, padding: "5px 8px", fontSize: 12 }}>{[2024,2025,2026,2027].map(y => <option key={y} value={y}>{y}</option>)}</select>
        <button onClick={doSnapshot} disabled={snapping} style={{ padding: "5px 14px", border: "none", borderRadius: 7, background: snapping ? "#d1d5db" : "#4f46e5", color: "#fff", cursor: snapping ? "not-allowed" : "pointer", fontSize: 12, fontWeight: 600 }}>{snapping ? "Đang chốt…" : "📌 Chốt sổ"}</button>
        <button onClick={doSyncMgr} disabled={syncing} title="Cập nhật điểm điều hành (Trưởng/Phó phòng) cho MỌI tháng đã chốt theo công thức mới — giữ nguyên điểm nhân viên" style={{ padding: "5px 14px", border: "1px solid #0ea5e9", borderRadius: 7, background: syncing ? "#e5e7eb" : "#f0f9ff", color: "#075985", cursor: syncing ? "not-allowed" : "pointer", fontSize: 12, fontWeight: 600 }}>{syncing ? "Đang đồng bộ…" : "🏛️ Đồng bộ điểm điều hành"}</button>
        <span style={{ fontSize: 11, color: "#9ca3af" }}>Tháng vừa kết thúc được tự chốt khi BGĐ/Admin đăng nhập, chỉ khi lãnh đạo Trung tâm đã chấm đủ tiêu chí chung và không còn việc chờ duyệt; chốt lại sẽ ghi đè theo dữ liệu hiện tại. Nút <b>Đồng bộ điểm điều hành</b> chỉ cập nhật dòng TP/PP cho các tháng đã chốt trước khi có công thức điều hành.</span>
      </div>
      ) : (
      <div style={{ borderTop: "1px dashed #e5e7eb", paddingTop: 10, fontSize: 11, color: "#9ca3af" }}>Sổ điểm do Ban Giám đốc/Quản trị viên chốt hàng tháng. Bạn xem được kết quả đã chốt bên dưới.</div>
      )}
    </div>

    <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #e5e7eb", overflow: "hidden" }}>
      <div style={{ padding: "8px 16px", borderBottom: "1px solid #e5e7eb", fontSize: 11, color: "#9ca3af" }}>Điểm lấy từ sổ đã chốt (không đổi khi dữ liệu sống bị sửa) · Điểm TB = trung bình các tháng đủ điều kiện · Ngưỡng: ≥{GRADE_MINS.excellent} HTXS · ≥{GRADE_MINS.good} HT tốt · ≥{GRADE_MINS.pass} HT · &lt;{GRADE_MINS.pass} KHT · <b>⚠</b> = cảnh báo giờ công (đang chạy thử, không đổi xếp loại; giờ tính theo dữ liệu hiện tại) · <span style={{ color: "#075985" }}>🏛️ ĐH = Trưởng/Phó phòng chấm theo điểm điều hành (kết quả cả phòng)</span> · <span style={{ color: "#b45309" }}>📌 Xếp loại tính từ T{GRADING_START.month}/{GRADING_START.year} (tháng trước đó là thử nghiệm, không tính)</span></div>
      {periodMonths.length === 0 ? <div style={{ padding: 30, textAlign: "center", color: "#9ca3af", fontSize: 13 }}>{periodLabel} nằm trước mốc bắt đầu xếp loại (T{GRADING_START.month}/{GRADING_START.year}) — không có dữ liệu để xếp loại.</div> : rows.length === 0 ? <div style={{ padding: 30, textAlign: "center", color: "#9ca3af", fontSize: 13 }}>Chưa có tháng nào trong {periodLabel} được chốt sổ — dùng nút "📌 Chốt sổ" ở trên.</div> : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 560 }}>
            <thead><tr style={{ background: "#f9fafb" }}>{["TT","Nhân viên","Phòng",...periodMonths.map(m => `T${m}`),"Điểm TB","Xếp loại"].map(h => <th key={h} style={{ padding: "8px 10px", textAlign: "left", fontSize: 11, fontWeight: 600, color: "#6b7280", borderBottom: "1px solid #e5e7eb", whiteSpace: "nowrap" }}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((e, i) => (
              <tr key={e.eid} style={{ borderBottom: "1px solid #f3f4f6" }}>
                <td style={{ padding: "8px 10px", color: "#9ca3af" }}>{i + 1}</td>
                <td style={{ padding: "8px 10px", fontWeight: 500, whiteSpace: "nowrap" }}>{e.name}{e.is_manager && <span title="Điểm điều hành (tính theo kết quả cả phòng)" style={{ marginLeft: 6, fontSize: 10, background: "#e0f2fe", color: "#075985", padding: "1px 6px", borderRadius: 6, fontWeight: 600 }}>🏛️ ĐH</span>}</td>
                <td style={{ padding: "8px 10px" }}><span style={{ background: DEPT_COLOR[e.dept] + "22", color: DEPT_COLOR[e.dept], fontSize: 11, padding: "2px 6px", borderRadius: 8 }}>{e.dept}</span></td>
                {periodMonths.map(m => { const r = e.months[m]; return <td key={m} style={{ padding: "8px 10px", textAlign: "center", color: r ? (r.eligible ? (r.score >= 80 ? "#15803d" : r.score >= 50 ? "#92400e" : "#b91c1c") : "#9ca3af") : "#d1d5db", fontWeight: r?.eligible ? 700 : 400, fontSize: r?.eligible ? 13 : 11 }} title={r && !r.eligible ? `Chưa đủ điều kiện (${r.total} việc)` : ""}>{r ? (r.eligible ? r.score : "KĐK") : "—"}</td>; })}
                <td style={{ padding: "8px 10px", textAlign: "center", fontWeight: 800, fontSize: 14, color: e.avg === null ? "#9ca3af" : e.avg >= 80 ? "#15803d" : e.avg >= 50 ? "#92400e" : "#b91c1c" }}>{e.avg ?? "—"}</td>
                <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}>{e.grade ? <span style={{ fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 10, background: e.grade.bg, color: e.grade.col }}>{e.grade.label}</span> : <span style={{ fontSize: 11, color: "#9ca3af" }}>Chưa đủ dữ liệu ({e.eligibleMonths} tháng ĐK)</span>}
                  {e.hoursCheck && !e.hoursCheck.ok && <div title={`Giờ của việc đã hoàn thành đạt ${e.hoursCheck.pct}% định mức, điều kiện ${e.hoursCheck.minPct}%. ${e.hoursCheck.estimatedPct}% số giờ là ước tính.`} style={{ marginTop: 3, fontSize: 11, color: "#b45309" }}>⚠ Chưa đủ điều kiện Xuất sắc: giờ {e.hoursCheck.pct}% &lt; {e.hoursCheck.minPct}%{e.hoursCheck.estimatedPct > 0 ? ` (ước tính ${e.hoursCheck.estimatedPct}%)` : ""}</div>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  </>);
}

// ═════════ TAB "ĐIỀU HÀNH" — góc nhìn BGĐ toàn đơn vị ═════════
export function ExecTab({ isMobile, computed, getEmp, setModal, loadComments, overloadThreshold = 5, deptLeaderName, hideApprovers = [] }) {
  const today = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }, []);

  // So sánh tỷ lệ hoàn thành liên tháng giữa các phòng (6 tháng gần nhất)
  const deptTrend = useMemo(() => {
    const out = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
      const y = d.getFullYear(), m = d.getMonth();
      const row = { name: `T${m + 1}/${String(y).slice(2)}` };
      for (const dept of DEPTS) {
        const mt = computed.filter(t => { const td = new Date(t.deadline); return td.getFullYear() === y && td.getMonth() === m && t.dept === dept; });
        row[dept] = mt.length ? Math.round(mt.filter(t => isCompletedStatus(t.status)).length / mt.length * 100) : null;
      }
      out.push(row);
    }
    return out;
  }, [computed, today]);

  // Top việc quá hạn lâu nhất toàn đơn vị — deadline phải chuẩn hoá về 00:00 giờ ĐỊA PHƯƠNG
  // (new Date("YYYY-MM-DD") parse ra 07:00 sáng giờ VN do hiểu là UTC, làm số ngày lệch mất 1)
  const atMidnight = s => { const d = new Date(s); d.setHours(0, 0, 0, 0); return d; };
  const topOverdue = useMemo(() => computed.filter(t => t.status === "overdue").map(t => ({ ...t, daysOver: Math.floor((today - atMidnight(t.deadline)) / 86400000) })).sort((a, b) => b.daysOver - a.daysOver).slice(0, 10), [computed, today]);

  // Tốc độ duyệt của từng người duyệt: thời gian trung bình từ lúc nhân viên yêu cầu đến lúc duyệt xong,
  // + số yêu cầu đang treo — đo cả phía quản lý chứ không chỉ đo nhân viên chậm.
  const approvalSpeed = useMemo(() => {
    const map = {};
    const ensure = n => (map[n] ??= { name: n, count: 0, hours: 0, pending: 0 });
    for (const t of computed) {
      if ((t.status === "completed" || t.status === "completed_late") && t.requested_at && t.rated_at && t.rated_by) {
        const a = parseNowStr(t.requested_at), b = parseNowStr(t.rated_at);
        if (!a || !b || isNaN(a) || isNaN(b) || b < a) continue;
        const r = ensure(t.rated_by); r.count++; r.hours += (b - a) / 3600000;
      }
      if (t.status === "pending_approval") {
        // Người DUYỆT (đang treo) = người có thẩm quyền duyệt việc này:
        //  - việc nhân viên TỰ TẠO → Trưởng phòng của phòng đó (KHÔNG phải người tạo — họ là người xin duyệt);
        //  - việc thường → người giao việc (created_by_name), hoặc người đã chuyển tiếp.
        const owner = t.self_created ? (deptLeaderName ? deptLeaderName(t.dept) : null) : (t.forwarded_by || t.created_by_name);
        if (owner && owner !== "chưa có lãnh đạo phòng") ensure(owner).pending++;
      }
    }
    const hide = new Set(hideApprovers || []);
    return Object.values(map).filter(r => !hide.has(r.name)).map(r => ({ ...r, avgH: r.count ? r.hours / r.count : null }))
      .sort((a, b) => b.pending - a.pending || (b.avgH ?? 0) - (a.avgH ?? 0));
  }, [computed, deptLeaderName, hideApprovers]);
  const fmtDur = h => h === null ? "—" : h < 1 ? "< 1 giờ" : h < 48 ? `${Math.round(h)} giờ` : `${Math.round(h / 24 * 10) / 10} ngày`;

  // Phân bổ khối lượng đang xử lý theo người — ai đang ôm nhiều việc nhất toàn đơn vị, không cần
  // mở từng trang Nhân viên riêng lẻ mới thấy được.
  const workloadByEmp = useMemo(() => {
    const map = new Map();
    for (const t of computed) {
      if (isCompletedStatus(t.status)) continue;
      const emp = getEmp?.(t.eid);
      if (!emp) continue;
      let r = map.get(t.eid);
      if (!r) { r = { eid: t.eid, name: emp.name, dept: emp.dept, count: 0 }; map.set(t.eid, r); }
      r.count++;
    }
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 12);
  }, [computed, getEmp]);
  const maxWorkload = workloadByEmp.length ? workloadByEmp[0].count : 1;

  // Chất lượng đánh giá theo phòng — % Xuất sắc/Tốt/TB/Kém trong số việc đã chấm, bổ sung góc nhìn
  // ngoài đúng/trễ hạn (1 phòng có thể đúng hạn cao nhưng chất lượng thấp mà biểu đồ trên không thấy được).
  const qualityByDept = useMemo(() => DEPTS.map(dept => {
    const rated = computed.filter(t => t.dept === dept && RATING[t.rating]);
    const byKey = RATING_KEYS.map(k => ({ key: k, count: rated.filter(t => t.rating === k).length }));
    return { dept, total: rated.length, byKey };
  }), [computed]);

  // Cảnh báo sớm: việc sắp đến hạn trong 7 ngày tới — nhìn về phía trước thay vì chỉ thấy khi đã quá hạn.
  const upcoming7d = useMemo(() => computed.filter(t => !isCompletedStatus(t.status) && t.status !== "overdue")
    .map(t => ({ ...t, daysLeft: Math.ceil((atMidnight(t.deadline) - today) / 86400000) }))
    .filter(t => t.daysLeft >= 0 && t.daysLeft <= 7)
    .sort((a, b) => a.daysLeft - b.daysLeft), [computed, today]);
  const upcoming7dByDept = useMemo(() => DEPTS.map(d => ({ dept: d, count: upcoming7d.filter(t => t.dept === d).length })), [upcoming7d]);
  // Bấm vào ô số của phòng để lọc danh sách "sắp đến hạn" theo phòng đó (bấm lại để bỏ lọc)
  const [upDept, setUpDept] = useState(null);
  const upcomingList = upDept ? upcoming7d.filter(t => t.dept === upDept) : upcoming7d;
  const upcomingLimit = upDept ? 30 : 8;

  return (<>
    <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #e5e7eb", padding: 16 }}>
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>📈 Tỷ lệ hoàn thành theo phòng — 6 tháng gần nhất</div>
      <div style={{ fontSize: 11, color: "#9ca3af", marginBottom: 12 }}>% việc hoàn thành trong số việc có hạn chót thuộc tháng đó — nhìn phòng nào đang đi xuống để chấn chỉnh sớm.</div>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={deptTrend}>
          <XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" /><Tooltip formatter={v => v === null ? "Không có việc" : v + "%"} /><Legend wrapperStyle={{ fontSize: 12 }} />
          {DEPTS.map(d => <Line key={d} type="monotone" dataKey={d} stroke={DEPT_COLOR[d]} strokeWidth={2} dot={{ r: 3 }} connectNulls />)}
        </LineChart>
      </ResponsiveContainer>
    </div>

    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 14 }}>
      <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #e5e7eb", padding: 16 }}>
        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 10 }}>🔴 Việc quá hạn lâu nhất toàn đơn vị</div>
        {topOverdue.length === 0 ? <div style={{ textAlign: "center", color: "#9ca3af", padding: 20, fontSize: 13 }}>🎉 Không có việc quá hạn</div> : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {topOverdue.map(t => (
              <div key={t.id} onClick={() => { setModal(t); loadComments(t.id); }} style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid #fecaca", background: "#fef2f2", cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 500, wordBreak: "break-word" }}>{t.title}</div>
                  <div style={{ fontSize: 11, color: "#6b7280", marginTop: 2 }}><span style={{ color: DEPT_COLOR[t.dept] }}>{t.dept}</span> · {getEmp?.(t.eid)?.name || "–"} · Hạn: {fmtDate(t.deadline)}</div>
                </div>
                <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 700, background: "#dc2626", color: "#fff", padding: "2px 8px", borderRadius: 10 }}>{t.daysOver} ngày</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #e5e7eb", padding: 16 }}>
        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>⏱️ Tốc độ duyệt của người duyệt</div>
        <div style={{ fontSize: 11, color: "#9ca3af", marginBottom: 10 }}>Thời gian trung bình từ lúc nhân viên yêu cầu đến lúc được duyệt — đo cả phía quản lý, không chỉ đo nhân viên.</div>
        {approvalSpeed.length === 0 ? <div style={{ textAlign: "center", color: "#9ca3af", padding: 20, fontSize: 13 }}>Chưa có dữ liệu duyệt</div> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead><tr style={{ background: "#f9fafb" }}>{["Người duyệt","Đã duyệt","TG duyệt TB","Đang treo"].map(h => <th key={h} style={{ padding: "7px 10px", textAlign: "left", fontSize: 11, fontWeight: 600, color: "#6b7280", borderBottom: "1px solid #e5e7eb" }}>{h}</th>)}</tr></thead>
            <tbody>{approvalSpeed.map(r => (
              <tr key={r.name} style={{ borderBottom: "1px solid #f3f4f6" }}>
                <td style={{ padding: "7px 10px", fontWeight: 500 }}>{r.name}</td>
                <td style={{ padding: "7px 10px", textAlign: "center" }}>{r.count}</td>
                <td style={{ padding: "7px 10px", color: r.avgH !== null && r.avgH > 48 ? "#b91c1c" : "#374151", fontWeight: r.avgH !== null && r.avgH > 48 ? 700 : 400 }}>{fmtDur(r.avgH)}</td>
                <td style={{ padding: "7px 10px" }}>{r.pending > 0 ? <span style={{ fontSize: 11, fontWeight: 700, background: "#fef3c7", color: "#92400e", padding: "2px 9px", borderRadius: 10 }}>{r.pending}</span> : <span style={{ color: "#9ca3af" }}>0</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </div>

    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 14 }}>
      <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #e5e7eb", padding: 16 }}>
        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>📊 Phân bổ khối lượng đang xử lý theo người</div>
        <div style={{ fontSize: 11, color: "#9ca3af", marginBottom: 12 }}>Số việc chưa hoàn thành đang ôm — đỏ = từ {overloadThreshold} việc trở lên (ngưỡng quá tải).</div>
        {workloadByEmp.length === 0 ? <div style={{ textAlign: "center", color: "#9ca3af", padding: 20, fontSize: 13 }}>Không có việc đang xử lý</div> : (
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            {workloadByEmp.map(r => {
              const over = r.count >= overloadThreshold;
              return (
                <div key={r.eid} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 108, flexShrink: 0, fontSize: 12, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={r.name}>{r.name}</div>
                  <div style={{ flex: 1, background: "#f3f4f6", borderRadius: 6, height: 16 }}>
                    <div style={{ width: `${Math.max(4, r.count / maxWorkload * 100)}%`, height: "100%", borderRadius: 6, background: over ? "#dc2626" : DEPT_COLOR[r.dept] }} />
                  </div>
                  <div style={{ width: 22, textAlign: "right", fontSize: 12, fontWeight: 700, color: over ? "#dc2626" : "#374151" }}>{r.count}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #e5e7eb", padding: 16 }}>
        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>🌟 Chất lượng đánh giá theo phòng</div>
        <div style={{ fontSize: 11, color: "#9ca3af", marginBottom: 12 }}>Tỷ lệ mức đánh giá trong số việc đã chấm — bổ sung góc nhìn ngoài đúng/trễ hạn.</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {qualityByDept.map(d => (
            <div key={d.dept}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                <span style={{ fontWeight: 600, color: DEPT_COLOR[d.dept] }}>{d.dept}</span>
                <span style={{ color: "#9ca3af" }}>{d.total} việc đã chấm</span>
              </div>
              {d.total === 0 ? <div style={{ fontSize: 11.5, color: "#d1d5db" }}>Chưa có việc nào được chấm điểm</div> : (
                <div style={{ display: "flex", height: 14, borderRadius: 7, overflow: "hidden" }}>
                  {d.byKey.filter(k => k.count > 0).map(k => (
                    <div key={k.key} title={`${RATING[k.key].label}: ${k.count}`} style={{ width: `${k.count / d.total * 100}%`, background: RATING[k.key].col }} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12, borderTop: "1px dashed #e5e7eb", paddingTop: 10 }}>
          {RATING_KEYS.map(k => <span key={k} style={{ fontSize: 11, display: "flex", alignItems: "center", gap: 4, color: "#6b7280" }}><span style={{ width: 8, height: 8, borderRadius: 2, background: RATING[k].col, display: "inline-block" }} />{RATING[k].label}</span>)}
        </div>
      </div>
    </div>

    <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #e5e7eb", padding: 16 }}>
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>⏳ Sắp đến hạn trong 7 ngày tới</div>
      <div style={{ fontSize: 11, color: "#9ca3af", marginBottom: 12 }}>Cảnh báo sớm để chủ động phân bổ lại, thay vì chỉ biết khi đã quá hạn.</div>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        {upcoming7dByDept.map(d => {
          const on = upDept === d.dept;
          return (
            <div key={d.dept} onClick={() => d.count > 0 && setUpDept(on ? null : d.dept)}
              title={d.count === 0 ? "Phòng này không có việc sắp đến hạn" : on ? "Bấm lại để bỏ lọc" : `Bấm để chỉ xem việc sắp đến hạn của ${d.dept}`}
              style={{ flex: 1, textAlign: "center", padding: "8px 6px", borderRadius: 8, background: DEPT_COLOR[d.dept] + (on ? "30" : "15"), border: "2px solid " + (on ? DEPT_COLOR[d.dept] : "transparent"), cursor: d.count > 0 ? "pointer" : "default", opacity: d.count === 0 ? 0.55 : 1, transition: "background 0.15s, border 0.15s", userSelect: "none" }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: DEPT_COLOR[d.dept] }}>{d.count}</div>
              <div style={{ fontSize: 11, color: DEPT_COLOR[d.dept] }}>{d.dept}</div>
            </div>
          );
        })}
      </div>
      {upDept && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10, padding: "6px 10px", borderRadius: 8, background: "#f8fafc", border: "1px solid #e5e7eb", flexWrap: "wrap" }}>
          <span style={{ fontSize: 12, color: "#374151" }}>Đang lọc: <b style={{ color: DEPT_COLOR[upDept] }}>{upDept}</b> · {upcomingList.length} việc{upcomingList.length > upcomingLimit ? ` (hiển thị ${upcomingLimit} đầu tiên)` : ""}</span>
          <button onClick={() => setUpDept(null)} style={{ fontSize: 11, padding: "3px 10px", borderRadius: 7, border: "1px solid #d1d5db", background: "#fff", cursor: "pointer", color: "#6b7280" }}>✕ Bỏ lọc</button>
        </div>
      )}
      {upcomingList.length === 0 ? <div style={{ textAlign: "center", color: "#9ca3af", padding: 12, fontSize: 13 }}>Không có việc nào sắp đến hạn trong 7 ngày tới</div> : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: upDept ? 460 : "none", overflowY: upDept ? "auto" : "visible" }}>
          {upcomingList.slice(0, upcomingLimit).map(t => (
            <div key={t.id} onClick={() => { setModal(t); loadComments(t.id); }} style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid #fde68a", background: "#fffbeb", cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 500, wordBreak: "break-word" }}>{t.title}</div>
                <div style={{ fontSize: 11, color: "#6b7280", marginTop: 2 }}><span style={{ color: DEPT_COLOR[t.dept] }}>{t.dept}</span> · {getEmp?.(t.eid)?.name || "–"} · Hạn: {fmtDate(t.deadline)}</div>
              </div>
              <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 700, background: "#f59e0b", color: "#fff", padding: "2px 8px", borderRadius: 10 }}>{t.daysLeft === 0 ? "Hôm nay" : `${t.daysLeft} ngày`}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  </>);
}

// ═════════ TAB "KQ NHIỆM VỤ" — báo cáo kết quả thực hiện nhiệm vụ theo thể thức văn bản hành chính,
// phỏng theo mẫu báo cáo UBND tỉnh gửi cấp trên (Tổng số / HT đúng hạn / HT trễ hạn / Chưa HT trong hạn /
// Chưa HT trễ hạn + 3 tỷ lệ trên tổng số giao), chia theo Phòng (thay "cấp Sở") rồi drill-down Nhân viên
// (thay "cấp Xã") vì QLCV chỉ có 1 cấp tổ chức thay vì 2 cấp như mẫu gốc.
const ORG_NAME = "Trung tâm Giám sát, Điều hành Đô thị thông minh tỉnh Đắk Lắk";
const PARENT_ORG = "SỞ KHOA HỌC VÀ CÔNG NGHỆ ĐẮK LẮK";
const ORG_LINE1 = "TRUNG TÂM GIÁM SÁT,";
const ORG_LINE2 = "ĐIỀU HÀNH ĐÔ THỊ THÔNG MINH";

// Quy đổi trạng thái nhiệm vụ hiện có (đã tính sẵn theo ngày hôm nay) sang đúng 4 nhóm của mẫu báo cáo —
// "chưa hoàn thành trong hạn" gồm mọi trạng thái chưa xong mà cũng chưa quá hạn (on_time/nearly_due/pending_approval).
function computeRow(tasks) {
  const total = tasks.length;
  const onTime = tasks.filter(t => t.status === "completed").length;
  const late = tasks.filter(t => t.status === "completed_late").length;
  const overdueNotDone = tasks.filter(t => t.status === "overdue").length;
  const pendingNotDone = total - onTime - late - overdueNotDone;
  const pct = n => total ? Math.round(n / total * 1000) / 10 : 0;
  // Bản QUY ĐỔI theo trọng số nhiệm vụ định kỳ (ngày 0.25 … năm 3; nhiệm vụ thường = 1)
  const sw = arr => Math.round(arr.reduce((s, t) => s + (t.weight ?? 1), 0) * 100) / 100;
  const totalW = sw(tasks);
  const onTimeW = sw(tasks.filter(t => t.status === "completed"));
  const lateW = sw(tasks.filter(t => t.status === "completed_late"));
  const overdueNotDoneW = sw(tasks.filter(t => t.status === "overdue"));
  const pendingNotDoneW = Math.round((totalW - onTimeW - lateW - overdueNotDoneW) * 100) / 100;
  const pctW = n => totalW ? Math.round(n / totalW * 1000) / 10 : 0;
  return { total, onTime, late, pendingNotDone, overdueNotDone, rOnTime: pct(onTime), rLate: pct(late), rOverdue: pct(overdueNotDone),
    totalW, onTimeW, lateW, pendingNotDoneW, overdueNotDoneW, rOnTimeW: pctW(onTimeW), rLateW: pctW(lateW), rOverdueW: pctW(overdueNotDoneW) };
}

export function TaskResultReportTab({ inp, computed, getEmp, currentUser }) {
  const now = useMemo(() => new Date(), []);
  const [preset, setPreset] = useState("h1");
  const [year, setYear] = useState(now.getFullYear());
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [docNumber, setDocNumber] = useState("");
  const [expandedDept, setExpandedDept] = useState(null);
  // Chế độ số liệu: đếm đầu việc (mặc định) hay quy đổi theo trọng số nhiệm vụ định kỳ
  const [wMode, setWMode] = useState(false);
  // Lấy đúng bộ số theo chế độ đang chọn — dùng chung cho bảng trên màn hình và bản in
  const V = r => wMode ? { total: r.totalW, onTime: r.onTimeW, late: r.lateW, pendingNotDone: r.pendingNotDoneW, overdueNotDone: r.overdueNotDoneW, rOnTime: r.rOnTimeW, rLate: r.rLateW, rOverdue: r.rOverdueW } : r;

  const range = useMemo(() => {
    if (preset === "custom") return { from: customFrom, to: customTo };
    if (preset === "h1") return { from: `${year}-01-01`, to: `${year}-06-30` };
    if (preset === "h2") return { from: `${year}-07-01`, to: `${year}-12-31` };
    if (preset === "year") return { from: `${year}-01-01`, to: `${year}-12-31` };
    const q = Number(preset[1]);
    const startM = (q - 1) * 3 + 1, endM = q * 3;
    const endDay = new Date(year, endM, 0).getDate();
    return { from: `${year}-${String(startM).padStart(2, "0")}-01`, to: `${year}-${String(endM).padStart(2, "0")}-${endDay}` };
  }, [preset, year, customFrom, customTo]);

  const periodLabel = useMemo(() => {
    if (preset === "custom") return `từ ${customFrom || "…"} đến ${customTo || "…"}`;
    if (preset === "h1") return `6 tháng đầu năm ${year}`;
    if (preset === "h2") return `6 tháng cuối năm ${year}`;
    if (preset === "year") return `năm ${year}`;
    return `quý ${preset[1]}/${year}`;
  }, [preset, year, customFrom, customTo]);

  const tasksInRange = useMemo(() => {
    if (!range.from || !range.to) return [];
    return computed.filter(t => t.deadline && t.deadline >= range.from && t.deadline <= range.to);
  }, [computed, range]);

  const deptRows = useMemo(() => DEPTS.map(dept => {
    const deptTasks = tasksInRange.filter(t => t.dept === dept);
    const empIds = [...new Set(deptTasks.map(t => t.eid))];
    const empRows = empIds.map(eid => ({ eid, name: getEmp?.(eid)?.name || "—", ...computeRow(deptTasks.filter(t => t.eid === eid)) })).sort((a, b) => b.total - a.total);
    return { dept, empRows, ...computeRow(deptTasks) };
  }), [tasksInRange, getEmp]);

  const grandTotal = useMemo(() => computeRow(tasksInRange), [tasksInRange]);
  const gt = V(grandTotal); // tổng cộng theo đúng chế độ đang chọn

  // Danh sách cá nhân trễ hạn nhiều nhất — cho đoạn nhận xét tự động trong bản in, giống mẫu gốc
  // có liệt kê "Các đơn vị có nhiều nhiệm vụ hoàn thành trễ hạn gồm: ...".
  const topBy = key => { const rows = []; for (const d of deptRows) for (const e of d.empRows) { const v = V(e)[key]; if (v > 0) rows.push({ label: `${e.name} (${d.dept})`, count: v }); } return rows.sort((a, b) => b.count - a.count).slice(0, 5); };
  const topLate = useMemo(() => topBy("late"), [deptRows, wMode]);
  const topOverdueNotDone = useMemo(() => topBy("overdueNotDone"), [deptRows, wMode]);

  const fmtPct = v => v.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";

  const printReport = () => {
    const rowHtml = (label, r, indent) => { const v = V(r); return `<tr${indent ? "" : ' style="font-weight:700;background:#f3f4f6"'}><td style="text-align:center">${indent ? "" : ""}</td><td style="${indent ? "padding-left:20px" : ""}">${label}</td><td style="text-align:center">${v.total}</td><td style="text-align:center">${v.onTime}</td><td style="text-align:center">${v.late}</td><td style="text-align:center">${v.pendingNotDone}</td><td style="text-align:center">${v.overdueNotDone}</td><td style="text-align:center">${fmtPct(v.rOnTime)}</td><td style="text-align:center">${fmtPct(v.rLate)}</td><td style="text-align:center">${fmtPct(v.rOverdue)}</td><td></td></tr>`; };
    const bodyHtml = deptRows.map((d, i) => rowHtml(`${i + 1}. ${d.dept}`, d, false) + d.empRows.map(e => rowHtml(e.name, e, true)).join("")).join("");
    const todayVN = now.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
    const [dd, mm, yyyy] = todayVN.split("/");
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Báo cáo kết quả thực hiện nhiệm vụ</title><style>
      body{font-family:"Times New Roman",serif;padding:28px;color:#111;font-size:13.5px;line-height:1.5}
      .hd{display:flex;justify-content:space-between;text-align:center;margin-bottom:6px}
      .hd div{width:46%} .hd b{display:block} .u{text-decoration:underline}
      .unit-line{font-weight:700}
      .unit-rule{width:120px;height:0;border-top:1px solid #000;margin:2px auto 6px}
      h1{font-size:15px;text-align:center;text-transform:uppercase;margin:18px 0 2px}
      h2{font-size:14px;text-align:center;font-weight:400;margin:0 0 20px}
      p{margin:6px 0;text-align:justify}
      table{width:100%;border-collapse:collapse;margin:14px 0;font-size:11.5px}
      th,td{border:1px solid #333;padding:4px 6px}
      th{background:#f0f0f0;text-align:center;font-size:11px}
      .sign{display:flex;justify-content:space-between;margin-top:40px;font-size:13px;text-align:center}
      .sign div{width:45%}
      @media print{button{display:none}}
    </style></head><body>
    <div class="hd">
      <div><div>${PARENT_ORG}</div><div class="unit-line">${ORG_LINE1}</div><div class="unit-line">${ORG_LINE2}</div><div class="unit-rule"></div><div>Số: ${docNumber || "……"}/BC-TTGSĐH</div></div>
      <div><b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><div class="u">Độc lập - Tự do - Hạnh phúc</div><div>—————————————</div><div>Đắk Lắk, ngày ${dd} tháng ${mm} năm ${yyyy}</div></div>
    </div>
    <h1>Báo cáo</h1>
    <h2>Kết quả thực hiện nhiệm vụ ${periodLabel}</h2>
    <p><b>1. Kết quả thực hiện nhiệm vụ ${periodLabel}</b></p>
    <p>Trong ${periodLabel}, ${ORG_NAME} đã triển khai thực hiện <b>${gt.total}</b> ${wMode ? "việc quy đổi" : "nhiệm vụ"}. Kết quả thực hiện như sau:</p>
    ${wMode ? '<p style="font-style:italic;font-size:12px;color:#444">(Số liệu tính theo <b>việc quy đổi</b>: nhiệm vụ sinh từ mẫu định kỳ được nhân trọng số theo tần suất — hàng ngày 0,25 · tuần 1 · 2 tuần 1,5 · tháng 2,5 · quý/6 tháng/năm 3; nhiệm vụ thường tính 1.)</p>' : ''}
    <p>- Số nhiệm vụ hoàn thành đúng hạn: <b>${gt.onTime}</b> nhiệm vụ, đạt <b>${fmtPct(gt.rOnTime)}</b> tổng số nhiệm vụ được giao.</p>
    <p>- Số nhiệm vụ hoàn thành trễ hạn: <b>${gt.late}</b> nhiệm vụ, chiếm <b>${fmtPct(gt.rLate)}</b>.${topLate.length ? " Các cá nhân có nhiều nhiệm vụ hoàn thành trễ hạn: " + topLate.map(r => `${r.label}: ${r.count} nhiệm vụ`).join("; ") + "." : ""}</p>
    <p>- Số nhiệm vụ trễ hạn nhưng chưa hoàn thành: <b>${gt.overdueNotDone}</b> nhiệm vụ, chiếm <b>${fmtPct(gt.rOverdue)}</b>.${topOverdueNotDone.length ? " Các cá nhân có nhiều nhiệm vụ trễ hạn chưa hoàn thành: " + topOverdueNotDone.map(r => `${r.label}: ${r.count} nhiệm vụ`).join("; ") + "." : ""}</p>
    <p>- Số nhiệm vụ đang thực hiện trong hạn: <b>${gt.pendingNotDone}</b> nhiệm vụ, chiếm <b>${fmtPct(100 - gt.rOnTime - gt.rLate - gt.rOverdue)}</b>.</p>
    <p><b>2. Kiến nghị</b></p>
    <p>- Đề nghị các phòng, cá nhân có nhiệm vụ trễ hạn khẩn trương rà soát, xác định rõ nguyên nhân, trách nhiệm, tiến độ xử lý; kịp thời báo cáo Ban Giám đốc đối với các nhiệm vụ khó khăn, vướng mắc, vượt thẩm quyền.</p>
    <p>- Tiếp tục nâng cao vai trò, trách nhiệm của người đứng đầu phòng trong theo dõi, đôn đốc thực hiện nhiệm vụ được giao, không để phát sinh tình trạng chậm xử lý, kéo dài thời gian thực hiện.</p>
    <p>Trên đây là kết quả thực hiện nhiệm vụ ${periodLabel}; kính báo cáo Ban Giám đốc xem xét, chỉ đạo./.</p>
    <p style="font-style:italic">(Phụ lục kèm theo)</p>
    <div class="sign"><div>NGƯỜI LẬP BÁO CÁO<br/><br/><br/><br/>${currentUser?.full_name || ""}</div><div>GIÁM ĐỐC<br/><br/><br/><br/></div></div>
    <div style="page-break-before:always">
    <h1 style="margin-top:0">Phụ lục</h1>
    <h2>Kết quả thực hiện nhiệm vụ ${periodLabel}<br/><span style="font-style:italic;font-weight:400;font-size:12px">(Kèm theo Báo cáo số: ${docNumber || "……"}/BC-TTGSĐH ngày ${dd} tháng ${mm} năm ${yyyy})</span></h2>
    <table><thead><tr><th>TT</th><th>Tên đơn vị/cá nhân</th><th>Tổng số</th><th>HT trong hạn</th><th>HT trễ hạn</th><th>Chưa HT trong hạn</th><th>Chưa HT trễ hạn</th><th>Tỷ lệ HT đúng hạn</th><th>Tỷ lệ HT trễ hạn</th><th>Tỷ lệ chưa HT trễ hạn</th><th>Ghi chú</th></tr></thead>
    <tbody>${bodyHtml}<tr style="font-weight:800;background:#e5e7eb"><td colspan="2" style="text-align:center">Tổng cộng</td><td style="text-align:center">${gt.total}</td><td style="text-align:center">${gt.onTime}</td><td style="text-align:center">${gt.late}</td><td style="text-align:center">${gt.pendingNotDone}</td><td style="text-align:center">${gt.overdueNotDone}</td><td style="text-align:center">${fmtPct(gt.rOnTime)}</td><td style="text-align:center">${fmtPct(gt.rLate)}</td><td style="text-align:center">${fmtPct(gt.rOverdue)}</td><td></td></tr></tbody>
    </table></div>
    <script>window.onload=()=>window.print()<\/script>
    </body></html>`;
    const w = window.open("", "_blank"); if (w) { w.document.write(html); w.document.close(); }
  };

  return (<>
    <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #e5e7eb", padding: "12px 16px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <span style={{ fontWeight: 600, fontSize: 14 }}>📄 KQ nhiệm vụ</span>
      <select value={preset} onChange={e => setPreset(e.target.value)} style={{ ...inp, width: "auto", padding: "6px 10px" }}>
        <option value="h1">6 tháng đầu năm</option><option value="h2">6 tháng cuối năm</option>
        <option value="q1">Quý 1</option><option value="q2">Quý 2</option><option value="q3">Quý 3</option><option value="q4">Quý 4</option>
        <option value="year">Cả năm</option><option value="custom">Tùy chọn khoảng ngày</option>
      </select>
      {preset !== "custom" ? (
        <select value={year} onChange={e => setYear(Number(e.target.value))} style={{ ...inp, width: 90, padding: "6px 10px" }}>{[2024, 2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}</select>
      ) : (<>
        <ViDate value={customFrom} onChange={e => setCustomFrom(e.target.value)} style={{ ...inp, width: "auto", padding: "6px 10px" }} />
        <span style={{ color: "#9ca3af" }}>→</span>
        <ViDate value={customTo} onChange={e => setCustomTo(e.target.value)} style={{ ...inp, width: "auto", padding: "6px 10px" }} />
      </>)}
      <input value={docNumber} onChange={e => setDocNumber(e.target.value)} placeholder="Số báo cáo (VD: 12)" style={{ ...inp, width: 150, padding: "6px 10px" }} />
      <div style={{ display: "flex", gap: 4 }}>
        {[[false, "Đầu việc"], [true, "Quy đổi"]].map(([m, lb]) => (
          <button key={lb} onClick={() => setWMode(m)} title={m ? "Nhân trọng số nhiệm vụ định kỳ (ngày 0.25 · tuần 1 · 2 tuần 1.5 · tháng 2.5 · quý/6 tháng/năm 3)" : "Đếm số đầu việc, mỗi nhiệm vụ = 1"} style={{ padding: "6px 12px", fontSize: 12, borderRadius: 7, cursor: "pointer", border: "1px solid " + (wMode === m ? "#4f46e5" : "#e5e7eb"), background: wMode === m ? "#eef2ff" : "#fff", color: wMode === m ? "#4338ca" : "#9ca3af", fontWeight: wMode === m ? 600 : 400 }}>{lb}</button>
        ))}
      </div>
      <button onClick={printReport} style={{ padding: "6px 14px", border: "1px solid #fca5a5", borderRadius: 7, background: "#fef2f2", cursor: "pointer", fontSize: 12, color: "#dc2626", fontWeight: 500 }}>🖨 In báo cáo</button>
    </div>

    <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #e5e7eb", overflow: "hidden" }}>
      <div style={{ padding: "8px 16px", borderBottom: "1px solid #e5e7eb", fontSize: 11, color: "#9ca3af" }}>Kỳ báo cáo: {periodLabel} · Tổng {gt.total} {wMode ? "việc quy đổi" : "nhiệm vụ"} (tính theo hạn chót trong kỳ) · Đang xem: <b style={{ color: "#4338ca" }}>{wMode ? "việc quy đổi theo trọng số" : "số đầu việc"}</b> — đổi bằng nút Đầu việc/Quy đổi ở trên, bản in cũng theo chế độ này · Bấm vào 1 phòng để xem chi tiết từng người</div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 760 }}>
          <thead><tr style={{ background: "#f9fafb" }}>{["TT", "Đơn vị/Nhân viên", "Tổng số", "HT trong hạn", "HT trễ hạn", "Chưa HT trong hạn", "Chưa HT trễ hạn", "Tỷ lệ đúng hạn", "Tỷ lệ HT trễ", "Tỷ lệ chưa HT trễ"].map(h => <th key={h} style={{ padding: "8px 8px", textAlign: "left", fontSize: 10.5, fontWeight: 600, color: "#6b7280", borderBottom: "1px solid #e5e7eb", whiteSpace: "nowrap" }}>{h}</th>)}</tr></thead>
          <tbody>
            {deptRows.map((d, i) => (<React.Fragment key={d.dept}>
              <tr onClick={() => setExpandedDept(expandedDept === d.dept ? null : d.dept)} style={{ cursor: "pointer", background: "#f3f4f6", fontWeight: 700 }}>
                <td style={{ padding: "8px" }}>{i + 1}</td>
                <td style={{ padding: "8px" }}>{expandedDept === d.dept ? "▾" : "▸"} <span style={{ color: DEPT_COLOR[d.dept] }}>{d.dept}</span></td>
                <td style={{ padding: "8px", textAlign: "center" }}>{V(d).total}</td>
                <td style={{ padding: "8px", textAlign: "center", color: "#15803d" }}>{V(d).onTime}</td>
                <td style={{ padding: "8px", textAlign: "center", color: "#b45309" }}>{V(d).late}</td>
                <td style={{ padding: "8px", textAlign: "center" }}>{V(d).pendingNotDone}</td>
                <td style={{ padding: "8px", textAlign: "center", color: "#b91c1c" }}>{V(d).overdueNotDone}</td>
                <td style={{ padding: "8px", textAlign: "center" }}>{V(d).rOnTime}%</td>
                <td style={{ padding: "8px", textAlign: "center" }}>{V(d).rLate}%</td>
                <td style={{ padding: "8px", textAlign: "center" }}>{V(d).rOverdue}%</td>
              </tr>
              {expandedDept === d.dept && d.empRows.map(e => (
                <tr key={e.eid} style={{ borderBottom: "1px solid #f3f4f6" }}>
                  <td></td>
                  <td style={{ padding: "6px 8px 6px 26px", color: "#374151" }}>{e.name}</td>
                  <td style={{ padding: "6px 8px", textAlign: "center" }}>{V(e).total}</td>
                  <td style={{ padding: "6px 8px", textAlign: "center" }}>{V(e).onTime}</td>
                  <td style={{ padding: "6px 8px", textAlign: "center" }}>{V(e).late}</td>
                  <td style={{ padding: "6px 8px", textAlign: "center" }}>{V(e).pendingNotDone}</td>
                  <td style={{ padding: "6px 8px", textAlign: "center" }}>{V(e).overdueNotDone}</td>
                  <td style={{ padding: "6px 8px", textAlign: "center" }}>{V(e).rOnTime}%</td>
                  <td style={{ padding: "6px 8px", textAlign: "center" }}>{V(e).rLate}%</td>
                  <td style={{ padding: "6px 8px", textAlign: "center" }}>{V(e).rOverdue}%</td>
                </tr>
              ))}
            </React.Fragment>))}
            <tr style={{ fontWeight: 800, background: "#eef2ff" }}>
              <td style={{ padding: "8px" }}></td>
              <td style={{ padding: "8px" }}>Tổng cộng</td>
              <td style={{ padding: "8px", textAlign: "center" }}>{gt.total}</td>
              <td style={{ padding: "8px", textAlign: "center" }}>{gt.onTime}</td>
              <td style={{ padding: "8px", textAlign: "center" }}>{gt.late}</td>
              <td style={{ padding: "8px", textAlign: "center" }}>{gt.pendingNotDone}</td>
              <td style={{ padding: "8px", textAlign: "center" }}>{gt.overdueNotDone}</td>
              <td style={{ padding: "8px", textAlign: "center" }}>{gt.rOnTime}%</td>
              <td style={{ padding: "8px", textAlign: "center" }}>{gt.rLate}%</td>
              <td style={{ padding: "8px", textAlign: "center" }}>{gt.rOverdue}%</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </>);
}

// ── DANH MỤC CÔNG VIỆC (không trùng lặp) ─────────────────────────────────────
// Gộp các nhiệm vụ theo TÊN (chuẩn hoá: bỏ khoảng trắng thừa, không phân biệt hoa/thường) trong 1 phòng + 1 tháng,
// để ra "danh mục đầu việc" phòng đã làm — mỗi đầu việc 1 dòng, kèm số lần & người thực hiện. Có xuất CSV.
const normTitle = s => (s || "").trim().toLowerCase().replace(/\s+/g, " ");
export function CatalogTab({ isMobile, inp, computed, getEmp, repMonth, setRepMonth, repYear, setRepYear }) {
  const [dept, setDept] = useState(DEPTS[0] || "__all");
  // Gộp theo tên → mỗi đầu việc 1 dòng; đánh dấu "recurring" nếu có nhiệm vụ tự sinh từ mẫu định kỳ (template_id/🔄).
  const { regular, recurring } = useMemo(() => {
    const inMonth = t => { const d = new Date(t.deadline); return !isNaN(d) && d.getFullYear() === repYear && d.getMonth() === repMonth; };
    const list = (computed || []).filter(t => (dept === "__all" || t.dept === dept) && inMonth(t));
    const map = new Map();
    for (const t of list) {
      const k = normTitle(t.title); if (!k) continue;
      let r = map.get(k);
      if (!r) { r = { title: (t.title || "").trim(), count: 0, people: new Set(), done: 0, over: 0, pending: 0, active: 0, recurring: false }; map.set(k, r); }
      r.count++;
      if (t.template_id || /^🔄/.test((t.title || "").trim())) r.recurring = true;
      const nm = getEmp?.(t.eid)?.name; if (nm) r.people.add(nm);
      if (isCompletedStatus(t.status)) r.done++;
      else if (t.status === "overdue" || t.status === "completed_late") r.over++;
      else if (t.status === "pending_approval") r.pending++;
      else r.active++;
    }
    const all = [...map.values()].sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
    return { regular: all.filter(r => !r.recurring), recurring: all.filter(r => r.recurring) };
  }, [computed, dept, repMonth, repYear, getEmp]);
  const nTasks = arr => arr.reduce((s, r) => s + r.count, 0);
  const exportCsv = () => {
    const header = ["STT", "Loại", "Tên công việc", "Số lần", "Người thực hiện", "Đã hoàn thành", "Trễ/Quá hạn", "Chờ duyệt", "Đang làm"];
    const all = [...regular.map(r => ({ ...r, loai: "Thường" })), ...recurring.map(r => ({ ...r, loai: "Định kỳ" }))];
    const lines = all.map((r, i) => [i + 1, r.loai, r.title, r.count, [...r.people].join("; "), r.done, r.over, r.pending, r.active]);
    const csv = "﻿" + [header, ...lines].map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a"); a.href = url; a.download = `danh-muc-cong-viec-${dept === "__all" ? "tat-ca" : dept}-T${repMonth + 1}-${repYear}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  const th = { padding: "8px 10px", textAlign: "left", fontSize: 11, fontWeight: 600, color: "#6b7280", borderBottom: "1px solid #e5e7eb", whiteSpace: "nowrap" };
  const td = { padding: "8px 10px", fontSize: 13, borderBottom: "1px solid #f3f4f6", verticalAlign: "top" };
  const renderGroup = (title, list, color) => (
    <div style={{ marginTop: 14 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color, marginBottom: 6 }}>{title} <span style={{ fontSize: 11.5, fontWeight: 400, color: "#9ca3af" }}>· {list.length} đầu việc · {nTasks(list)} nhiệm vụ</span></div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 560 }}>
          <thead><tr style={{ background: "#f9fafb" }}>{["#", "Tên công việc", "Số lần", "Người thực hiện", "Tình trạng"].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {list.length === 0 ? <tr><td style={td} colSpan={5}><span style={{ color: "#9ca3af" }}>Không có.</span></td></tr> : list.map((r, i) => (
              <tr key={i}>
                <td style={{ ...td, color: "#9ca3af" }}>{i + 1}</td>
                <td style={{ ...td, fontWeight: 500 }}>{r.title}{r.count > 1 && <span style={{ marginLeft: 6, fontSize: 11, background: "#eef2ff", color: "#4338ca", padding: "1px 7px", borderRadius: 8 }}>×{r.count}</span>}</td>
                <td style={{ ...td, textAlign: "center" }}>{r.count}</td>
                <td style={td}><span style={{ fontSize: 12, color: "#374151" }}>{[...r.people].join(", ") || "–"}</span></td>
                <td style={td}><div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                  {r.done > 0 && <span style={{ fontSize: 11, background: "#dcfce7", color: "#15803d", padding: "1px 7px", borderRadius: 8 }}>✓ {r.done}</span>}
                  {r.over > 0 && <span style={{ fontSize: 11, background: "#fee2e2", color: "#b91c1c", padding: "1px 7px", borderRadius: 8 }}>trễ {r.over}</span>}
                  {r.pending > 0 && <span style={{ fontSize: 11, background: "#fef3c7", color: "#92400e", padding: "1px 7px", borderRadius: 8 }}>chờ {r.pending}</span>}
                  {r.active > 0 && <span style={{ fontSize: 11, background: "#e0e7ff", color: "#4338ca", padding: "1px 7px", borderRadius: 8 }}>đang {r.active}</span>}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
  const empty = regular.length === 0 && recurring.length === 0;
  return (
    <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #e5e7eb", padding: 16 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 8 }}>
        <div style={{ fontWeight: 700, fontSize: 14 }}>📋 Danh mục công việc</div>
        <select value={dept} onChange={e => setDept(e.target.value)} style={{ ...inp, width: "auto", padding: "6px 8px", fontSize: 12 }}>
          <option value="__all">Tất cả phòng</option>{DEPTS.map(d => <option key={d} value={d}>{deptLabel(d)}</option>)}
        </select>
        <select value={repMonth} onChange={e => setRepMonth(Number(e.target.value))} style={{ ...inp, width: "auto", padding: "6px 8px", fontSize: 12 }}>{VI_MONTHS.map((m, i) => <option key={i} value={i}>{m}</option>)}</select>
        <select value={repYear} onChange={e => setRepYear(Number(e.target.value))} style={{ ...inp, width: "auto", padding: "6px 8px", fontSize: 12 }}>{[2024, 2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}</select>
        <span style={{ marginLeft: "auto", fontSize: 12, color: "#6b7280" }}><b style={{ color: "#4338ca" }}>{regular.length + recurring.length}</b> đầu việc · {nTasks(regular) + nTasks(recurring)} nhiệm vụ</span>
        {!empty && <button onClick={exportCsv} style={{ border: "1px solid #c7d2fe", background: "#eef2ff", color: "#4338ca", borderRadius: 8, padding: "6px 12px", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>⬇ Xuất CSV</button>}
      </div>
      <div style={{ fontSize: 11.5, color: "#9ca3af", marginBottom: 4 }}>Gộp các nhiệm vụ CÙNG TÊN thành 1 đầu việc (theo hạn chót trong tháng), kèm số lần ×N. Tách riêng việc thường & việc định kỳ.</div>
      {empty ? <div style={{ padding: 20, textAlign: "center", color: "#9ca3af", fontSize: 13 }}>Không có công việc nào trong kỳ này.</div> : (<>
        {renderGroup("📌 Việc thường (phát sinh/được giao)", regular, "#b45309")}
        {renderGroup("🔄 Việc định kỳ", recurring, "#4338ca")}
      </>)}
    </div>
  );
}
