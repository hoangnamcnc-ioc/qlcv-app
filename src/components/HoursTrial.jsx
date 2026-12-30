import { useMemo, useState } from "react";
import { DEPTS, VI_MONTHS, FULL_ACCESS, EXEC_ROLES, isRankable, wasActiveIn, deptLabel, DEPT_COLOR, GRADE_MINS } from "../constants";
import { yearOptions, toLocalYMD } from "../helpers";
import { gradeFor } from "../kpiFramework";
import { empLevel } from "../approvalRules";
import { monthNormHours } from "../workHours";
import { staffTrial, managerTrial, execTrial, monthPace, hoursStatus, HOURS_LEVEL, TARGET_CHOICES, DEFAULT_TARGET_PCT } from "../hoursScore";

const vn = x => String(Math.round(x * 10) / 10).replace(".", ",");
const GRADE = { excellent: "Xuất sắc", good: "Tốt", pass: "Hoàn thành", fail: "Không hoàn thành" };
const gr = s => (s == null ? "" : GRADE[gradeFor(s, GRADE_MINS)]);
const CAUSE = { assign: ["Chưa được giao đủ việc (không trừ điểm)", "#b45309"], both: ["Chưa được giao đủ, phần được giao cũng chưa xong", "#b45309"], finish: ["Giao đủ, chưa hoàn thành đủ", "#b91c1c"], "": ["Đủ giờ", "#15803d"] };
const td = { padding: "7px 10px" }, th = { ...td, textAlign: "left", fontWeight: 600, color: "#6b7280" }, sub = { fontSize: 11.5, color: "#6b7280" };
const Score = ({ s, note }) => (s == null ? <span style={{ color: "#9ca3af" }}>—</span> : <><b>{s}</b> <span style={sub}>{note || gr(s)}</span></>);
const staffGrade = r => (r.trial != null && !r.enough && gradeFor(r.trial, GRADE_MINS) === "excellent" ? "Chưa xét Xuất sắc (thiếu giờ)" : gr(r.trial));
const staffNote = r => [CAUSE[r.cause][0], r.multi ? `${r.multi} việc nhiều tháng` : "", r.byHours ? "ít việc nhưng đủ giờ, được xếp hạng" : r.official != null && !r.eligible ? "chưa đủ điều kiện xếp hạng" : ""].filter(Boolean).join(" · ");
const slowNote = a => (a?.total ? `duyệt chậm ${a.slow}/${a.total}` : "chưa có lượt duyệt");
const mgrNote = r => (r.head ? `${r.enough}/${r.staff} nhân viên được giao đủ giờ` : r.trial == null ? "chưa có việc phụ trách có kết quả" : `${r.count} việc phụ trách có kết quả`) + ` · ${slowNote(r.approval)}`;

// CHẠY THỬ: điểm hiện hành và điểm theo giờ đặt cạnh nhau. Chỉ để tham khảo, không ghi vào sổ điểm.
export default function HoursTrial({ employees, users, managerRoles, currentUser, calcMonthPerf, managerPerf, trialData, approverOf, holidays, annualHours, leave, month, setMonth, year, setYear, inp }) {
  const [pct, setPct] = useState(DEFAULT_TARGET_PCT);
  const myDept = (employees || []).find(e => e.id === currentUser?.employee_id)?.dept;
  const full = FULL_ACCESS.includes(currentUser?.role);
  const ym = `${year}-${String(month + 1).padStart(2, "0")}`;
  const { data, execs } = useMemo(() => {
    const emps = (employees || []).filter(e => wasActiveIn(e, year, month + 1)), approvals = trialData.approvals(year, month, approverOf);
    const uids = id => (users || []).filter(u => u.employee_id === id).map(u => u.id);
    const data = (full ? DEPTS : DEPTS.filter(d => d === myDept)).map(d => {
      const people = emps.filter(e => e.dept === d && isRankable(e));
      const staff = people.filter(e => !managerRoles.includes(e.role)).map(e => ({ e, ...staffTrial(calcMonthPerf(e.id, year, month), trialData.hours(e.id, ym), monthNormHours(annualHours, leave?.[ym]?.[e.id]), pct) })).sort((a, b) => a.fill - b.fill || a.e.name.localeCompare(b.e.name, "vi"));
      const mgr = people.filter(e => managerRoles.includes(e.role)).map(e => {
        const head = empLevel(e) === 3, mp = managerPerf(e.id, year, month), part = head ? mp : trialData.ownPart(e, uids(e.id), year, month);
        return { e, head, count: part.count, official: mp.breakdown ? mp.perfScore : null, ...managerTrial(part, staff, approvals.get(e.name), head) };
      }).sort((a, b) => b.head - a.head);
      return { d, staff, mgr, evalPct: trialData.deptEval(d, year, month) };
    });
    const execs = !full ? [] : emps.filter(e => EXEC_ROLES.includes(e.role)).map(e => {
      const ds = e.oversees_dept ? data.filter(x => x.d === e.oversees_dept) : data, c = trialData.common(e.id, year, month);
      return { e, scope: e.oversees_dept ? deptLabel(e.oversees_dept) : "Toàn Trung tâm", ...execTrial(ds, approvals.get(e.name), c.total, c.evalWeight) };
    });
    return { data: data.filter(x => x.staff.length || x.mgr.length), execs };
  }, [employees, users, full, myDept, year, month, pct, calcMonthPerf, managerPerf, trialData, approverOf, leave, annualHours, managerRoles, ym]);
  const pace = monthPace(ym, toLocalYMD(new Date()), holidays), at = useMemo(() => new Date(), [trialData]); // eslint-disable-line react-hooks/exhaustive-deps
  const level = r => hoursStatus(r, r.target, pace).level;
  const all = data.flatMap(x => x.staff), short = all.filter(r => r.cause), done = all.reduce((s, r) => s + r.done, 0);
  const est = done ? Math.round(all.reduce((s, r) => s + r.done * r.estimatedPct, 0) / done) : 0;
  const box = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10 };

  const exportCsv = () => {
    const q = v => `"${String(v ?? "").replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
    const lines = [["Phòng", "Họ tên", "Giờ được giao", "Giờ hoàn thành", "Giờ chuẩn", "Đạt giờ chuẩn", "Điểm hiện hành", "Điểm theo giờ", "Xếp loại theo giờ", "Mức đạt giờ", "Nhận xét"]];
    for (const r of execs) lines.push(["Ban Giám đốc", `${r.e.name} (${r.e.role})`, "", "", "", "", "", r.trial, gr(r.trial), "", `${r.scope}; kết quả phòng ${r.result ?? "chưa có"}; ${r.enough}/${r.staff} nhân viên đủ giờ; ${slowNote(r.approval)}`]);
    for (const x of data) {
      for (const r of x.mgr) lines.push([x.d, `${r.e.name} (${r.e.role})`, "", "", "", "", r.official, r.trial, gr(r.trial), "", mgrNote(r)]);
      for (const r of x.staff) lines.push([x.d, r.e.name, vn(r.assigned), vn(r.done), vn(r.target), `${Math.round(r.fill * 100)}%`, r.official, r.trial, staffGrade(r), HOURS_LEVEL[level(r)][0], staffNote(r)]);
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.map(l => l.map(q).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `Diem_theo_gio_chay_thu_${ym}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const head = l => <thead><tr style={{ background: "#f9fafb" }}>{l.map(x => <th key={x} style={th}>{x}</th>)}</tr></thead>;
  return (
    <>
      <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10, padding: "10px 16px", fontSize: 12.5, color: "#1e40af", lineHeight: 1.6 }}>
        🧪 <b>Chạy thử, chưa dùng để xếp loại.</b> Phần điểm nhiệm vụ nhân với tỷ lệ giờ, cộng tiêu chí chung.
        <details><summary style={{ cursor: "pointer" }}>Cách tính</summary>
          <div>• <b>Nhân viên:</b> giờ hoàn thành ÷ giờ được giao, tính tới giờ chuẩn. Thiếu giờ vì không được giao thì không bị trừ, nhưng chưa xét Xuất sắc. Đủ giờ thì được xếp hạng dù ít việc.</div>
          <div>• <b>Trưởng phòng:</b> kết quả cả phòng × mức giao đủ việc cho nhân viên. <b>Phó phòng:</b> kết quả phần việc mình làm, giao hoặc nghiệm thu.</div>
          <div>• <b>Ban Giám đốc:</b> 80% kết quả các phòng phụ trách, 20% tỷ lệ nhân viên đủ giờ. Chưa được gán phòng phụ trách thì tính toàn Trung tâm.</div>
          <div>• <b>Lãnh đạo duyệt chậm</b> (quá 1 ngày làm việc) bị trừ tối đa 10% phần điểm nhiệm vụ.</div>
          <div>• <b>Việc kéo dài nhiều tháng</b> được chia giờ theo ngày làm việc từng tháng; đang làm dở thì ghi nhận theo % tiến độ. Việc đã gửi, đang chờ duyệt vẫn được tính giờ.</div>
          <div>• <b>Ca trực</b> đã trả tiền hoặc nghỉ bù không tính vào KPI.</div>
        </details>
      </div>
      <div style={{ ...box, padding: "12px 16px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", fontSize: 13 }}>
        <select aria-label="Tháng" value={month} onChange={e => setMonth(Number(e.target.value))} style={{ ...inp, width: "auto", padding: "6px 10px" }}>{VI_MONTHS.map((m, i) => <option key={i} value={i}>{m}</option>)}</select>
        <select aria-label="Năm" value={year} onChange={e => setYear(Number(e.target.value))} style={{ ...inp, width: 90, padding: "6px 10px" }}>{yearOptions(2024).map(y => <option key={y} value={y}>{y}</option>)}</select>
        <label>Mốc đủ giờ: <select value={pct} onChange={e => setPct(Number(e.target.value))} style={{ ...inp, width: "auto", padding: "6px 10px" }}>{TARGET_CHOICES.map(p => <option key={p} value={p}>{p}% định mức ({vn(annualHours / 12 * p / 100)} giờ)</option>)}</select></label>
        <button onClick={exportCsv} style={{ padding: "7px 12px", border: "1px solid #d1d5db", borderRadius: 7, background: "#fff", cursor: "pointer", fontSize: 12.5 }}>📤 Xuất CSV</button>
        <span style={{ color: "#6b7280" }}>{all.length - short.length}/{all.length} nhân viên đủ giờ · {all.filter(r => r.assignRatio < 1).length} người chưa được giao đủ việc{pace > 0 && pace < 1 ? ` · đã qua ${Math.round(pace * 100)}% số ngày làm việc` : ""}</span>
        <span style={{ ...sub, marginLeft: "auto" }}>🔄 Số liệu lúc {at.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}, tự làm mới mỗi 5 phút</span>
      </div>
      {est > 30 && <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10, padding: "10px 16px", fontSize: 12.5, color: "#92400e" }}>⚠️ {est}% số giờ là <b>ước tính</b> từ hệ số vì mã KPI chưa có giờ thật. Nhập giờ ở Quản lý nhân sự → Danh mục sản phẩm trước khi dựa vào bảng này để quyết định.</div>}
      {execs.length > 0 && <div style={{ ...box, overflowX: "auto" }}>
        <div style={{ padding: "10px 16px", fontWeight: 600, fontSize: 13.5 }}>Ban Giám đốc</div>
        <table style={{ width: "100%", minWidth: 720, borderCollapse: "collapse", fontSize: 12.5 }}>
          {head(["Họ tên", "Phụ trách", "Kết quả phòng", "Nhân viên đủ giờ", "Điểm tham khảo", "Nhận xét"])}
          <tbody>{execs.map(r => <tr key={r.e.id} style={{ borderTop: "1px solid #f3f4f6" }}><td style={td}><b>{r.e.name}</b><div style={sub}>{r.e.role}</div></td><td style={td}>{r.scope}</td><td style={td}>{r.result ?? "—"}</td><td style={td}>{r.enough}/{r.staff}</td><td style={td}><Score s={r.trial} /></td><td style={td}>{slowNote(r.approval)}{r.provisional && r.trial != null ? " · tạm tính, chưa có tiêu chí chung" : ""}</td></tr>)}</tbody>
        </table>
      </div>}
      {data.map(x => (
        <div key={x.d} style={{ ...box, overflowX: "auto" }}>
          <div style={{ padding: "10px 16px", fontWeight: 600, fontSize: 13.5, color: DEPT_COLOR[x.d] }}>{deptLabel(x.d)}</div>
          <table style={{ width: "100%", minWidth: 760, borderCollapse: "collapse", fontSize: 12.5 }}>
            {head(["Họ tên", "Giờ được giao", "Hoàn thành / giờ chuẩn", "Đạt", "Điểm hiện hành", "Điểm theo giờ", "Nhận xét"])}
            <tbody>
              {x.mgr.map(r => <tr key={r.e.id} style={{ borderTop: "1px solid #f3f4f6", background: "#faf5ff" }}><td style={td}><b>{r.e.name}</b><div style={sub}>{r.e.role}</div></td><td style={td} colSpan={2}>{r.head ? "Kết quả phòng × mức giao đủ việc" : "Phần việc phụ trách"}</td><td style={td}>{r.head ? `${Math.round(r.ratio * 100)}%` : "—"}</td><td style={td}><Score s={r.official} /></td><td style={td}><Score s={r.trial} /></td><td style={td}>{mgrNote(r)}</td></tr>)}
              {x.staff.map(r => <tr key={r.e.id} style={{ borderTop: "1px solid #f3f4f6" }}><td style={td}>{r.e.name}</td><td style={td}>{vn(r.assigned)}</td><td style={td}>{vn(r.done)} / {vn(r.target)}</td><td style={td}>{Math.round(r.fill * 100)}%<div style={{ fontSize: 11.5, fontWeight: 600, color: HOURS_LEVEL[level(r)][1] }}>{HOURS_LEVEL[level(r)][0]}</div></td><td style={td}><Score s={r.official} /></td><td style={td}><Score s={r.trial} note={staffGrade(r)} /></td><td style={{ ...td, color: CAUSE[r.cause][1] }}>{staffNote(r)}</td></tr>)}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}
