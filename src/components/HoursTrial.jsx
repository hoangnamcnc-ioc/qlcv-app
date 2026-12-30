import { useMemo, useState } from "react";
import { DEPTS, VI_MONTHS, FULL_ACCESS, isRankable, wasActiveIn, deptLabel, DEPT_COLOR, GRADE_MINS } from "../constants";
import { yearOptions } from "../helpers";
import { gradeFor } from "../kpiFramework";
import { staffTrial, managerTrial, TARGET_CHOICES, DEFAULT_TARGET_PCT } from "../hoursScore";

const vn = x => String(Math.round(x * 10) / 10).replace(".", ",");
const GRADE = { excellent: "Xuất sắc", good: "Tốt", pass: "Hoàn thành", fail: "Không hoàn thành" };
const gr = s => (s == null ? "" : GRADE[gradeFor(s, GRADE_MINS)]);
const CAUSE = { assign: ["Chưa được giao đủ việc", "#b45309"], finish: ["Giao đủ, chưa hoàn thành đủ", "#b91c1c"], "": ["Đủ giờ", "#15803d"] };
const td = { padding: "7px 10px" }, th = { ...td, textAlign: "left", fontWeight: 600, color: "#6b7280" };
const Score = ({ s }) => (s == null ? <span style={{ color: "#9ca3af" }}>—</span> : <><b>{s}</b> <span style={{ color: "#6b7280", fontSize: 11.5 }}>{gr(s)}</span></>);

// CHẠY THỬ: điểm hiện hành và điểm theo giờ đặt cạnh nhau. Chỉ để tham khảo, không ghi vào sổ điểm.
export default function HoursTrial({ employees, managerRoles, currentUser, calcMonthPerf, managerPerf, hoursInfo, annualHours, leave, month, setMonth, year, setYear, inp }) {
  const [pct, setPct] = useState(DEFAULT_TARGET_PCT);
  const myDept = (employees || []).find(e => e.id === currentUser?.employee_id)?.dept;
  const full = FULL_ACCESS.includes(currentUser?.role);
  const ym = `${year}-${String(month + 1).padStart(2, "0")}`;
  const data = useMemo(() => (full ? DEPTS : DEPTS.filter(d => d === myDept)).map(d => {
    const people = (employees || []).filter(e => e.dept === d && isRankable(e) && wasActiveIn(e, year, month + 1));
    const hi = (id, mode) => hoursInfo(id, year, month, mode, annualHours, leave?.[ym]?.[id] || 0);
    const staff = people.filter(e => !managerRoles.includes(e.role)).map(e => ({ e, ...staffTrial(calcMonthPerf(e.id, year, month), hi(e.id, true), hi(e.id, "completed"), pct) })).sort((a, b) => a.ratio - b.ratio || a.e.name.localeCompare(b.e.name, "vi"));
    const mgr = people.filter(e => managerRoles.includes(e.role)).map(e => ({ e, ...managerTrial(managerPerf(e.id, year, month), staff) }));
    return { d, staff, mgr };
  }).filter(x => x.staff.length || x.mgr.length), [employees, full, myDept, year, month, pct, hoursInfo, calcMonthPerf, managerPerf, leave, annualHours, managerRoles, ym]);
  const all = data.flatMap(x => x.staff), short = all.filter(r => r.cause), done = all.reduce((s, r) => s + r.done, 0);
  const est = done ? Math.round(all.reduce((s, r) => s + r.done * r.estimatedPct, 0) / done) : 0;
  const box = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10 };

  const exportCsv = () => {
    const q = v => `"${String(v ?? "").replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
    const lines = [["Phòng", "Họ tên", "Giờ được giao", "Giờ hoàn thành", "Giờ chuẩn", "Tỷ lệ", "Điểm hiện hành", "Điểm theo giờ", "Nhận xét"]];
    for (const x of data) {
      for (const r of x.mgr) lines.push([x.d, `${r.e.name} (${r.e.role})`, "", "", "", `${Math.round(r.ratio * 100)}%`, r.official, r.trial, `${r.enough}/${r.staff} nhân viên được giao đủ giờ`]);
      for (const r of x.staff) lines.push([x.d, r.e.name, vn(r.assigned), vn(r.done), vn(r.target), `${Math.round(r.ratio * 100)}%`, r.official, r.trial, CAUSE[r.cause][0]]);
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.map(l => l.map(q).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `Diem_theo_gio_chay_thu_${ym}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <>
      <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10, padding: "10px 16px", fontSize: 12.5, color: "#1e40af", lineHeight: 1.6 }}>
        🧪 <b>Chạy thử, chưa dùng để xếp loại.</b> Điểm theo giờ = tiêu chí chung + phần điểm nhiệm vụ × tỷ lệ <b>giờ hoàn thành ÷ giờ chuẩn</b> (tối đa 100%, làm vượt không cộng thêm). Trưởng, Phó phòng tính theo mức giao đủ việc cho nhân viên trong phòng. Việc tính vào tháng có hạn chót.
      </div>
      <div style={{ ...box, padding: "12px 16px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", fontSize: 13 }}>
        <select aria-label="Tháng" value={month} onChange={e => setMonth(Number(e.target.value))} style={{ ...inp, width: "auto", padding: "6px 10px" }}>{VI_MONTHS.map((m, i) => <option key={i} value={i}>{m}</option>)}</select>
        <select aria-label="Năm" value={year} onChange={e => setYear(Number(e.target.value))} style={{ ...inp, width: 90, padding: "6px 10px" }}>{yearOptions(2024).map(y => <option key={y} value={y}>{y}</option>)}</select>
        <label>Mốc đủ giờ: <select value={pct} onChange={e => setPct(Number(e.target.value))} style={{ ...inp, width: "auto", padding: "6px 10px" }}>{TARGET_CHOICES.map(p => <option key={p} value={p}>{p}% định mức ({vn(Math.round(annualHours / 12 * 10) / 10 * p / 100)} giờ)</option>)}</select></label>
        <button onClick={exportCsv} style={{ padding: "7px 12px", border: "1px solid #d1d5db", borderRadius: 7, background: "#fff", cursor: "pointer", fontSize: 12.5 }}>📤 Xuất CSV</button>
        <span style={{ color: "#6b7280" }}>{all.length - short.length}/{all.length} nhân viên đủ giờ · {short.filter(r => r.cause === "assign").length} người chưa được giao đủ việc</span>
      </div>
      {est > 30 && <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10, padding: "10px 16px", fontSize: 12.5, color: "#92400e" }}>⚠️ {est}% số giờ là <b>ước tính</b> từ hệ số vì mã KPI chưa có giờ thật. Nhập giờ ở Quản lý nhân sự → Danh mục sản phẩm trước khi dựa vào bảng này để quyết định.</div>}
      {data.map(x => (
        <div key={x.d} style={{ ...box, overflowX: "auto" }}>
          <div style={{ padding: "10px 16px", fontWeight: 600, fontSize: 13.5, color: DEPT_COLOR[x.d] }}>{deptLabel(x.d)}</div>
          <table style={{ width: "100%", minWidth: 720, borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead><tr style={{ background: "#f9fafb" }}><th style={th}>Họ tên</th><th style={th}>Giờ được giao</th><th style={th}>Hoàn thành / giờ chuẩn</th><th style={th}>Tỷ lệ</th><th style={th}>Điểm hiện hành</th><th style={th}>Điểm theo giờ</th><th style={th}>Nhận xét</th></tr></thead>
            <tbody>
              {x.mgr.map(r => <tr key={r.e.id} style={{ borderTop: "1px solid #f3f4f6", background: "#faf5ff" }}><td style={td}><b>{r.e.name}</b><div style={{ fontSize: 11.5, color: "#6b7280" }}>{r.e.role}</div></td><td style={td} colSpan={2}>Theo mức giao việc của phòng</td><td style={td}>{Math.round(r.ratio * 100)}%</td><td style={td}><Score s={r.official} /></td><td style={td}><Score s={r.trial} /></td><td style={td}>{r.enough}/{r.staff} nhân viên được giao đủ giờ</td></tr>)}
              {x.staff.map(r => <tr key={r.e.id} style={{ borderTop: "1px solid #f3f4f6" }}><td style={td}>{r.e.name}</td><td style={td}>{vn(r.assigned)}</td><td style={td}>{vn(r.done)} / {vn(r.target)}</td><td style={td}>{Math.round(r.ratio * 100)}%</td><td style={td}><Score s={r.official} /></td><td style={td}><Score s={r.trial} /></td><td style={{ ...td, color: CAUSE[r.cause][1] }}>{CAUSE[r.cause][0]}</td></tr>)}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}
