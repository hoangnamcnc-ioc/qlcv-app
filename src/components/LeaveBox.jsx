import { useState } from "react";
import { ViDate } from "./ViDate";
import { fmtDate, todayStr } from "../helpers";
import { LEAVE_KINDS } from "../leaveDates";

// LỊCH NGHỈ của nhân viên trong phòng: việc hằng ngày không sinh ra và không đến hạn trong những ngày này.
export default function LeaveBox({ people, ym, leaves, onAdd, onRemove }) {
  const empty = { eid: "", from: todayStr, to: todayStr, kind: "phep" };
  const [d, setD] = useState(empty), [busy, setBusy] = useState(false);
  const ids = new Map(people.map(e => [e.id, e.name]));
  const list = (leaves || []).filter(l => ids.has(l.eid) && (l.to >= todayStr || l.from.slice(0, 7) <= ym && ym <= l.to.slice(0, 7))).sort((a, b) => a.from.localeCompare(b.from));
  const s = { padding: "5px 8px", border: "1px solid #d1d5db", borderRadius: 6, fontSize: 12.5 };
  const add = async () => { setBusy(true); if (await onAdd(d)) setD(empty); setBusy(false); };
  return (
    <div style={{ marginTop: 14, borderTop: "1px solid #f3f4f6", paddingTop: 10 }}>
      <div style={{ fontSize: 12.5, fontWeight: 600 }}>🏖️ Lịch nghỉ</div>
      <div style={{ fontSize: 11.5, color: "#6b7280", marginBottom: 6 }}>Trong ngày nghỉ, việc hằng ngày không được tạo và hạn việc định kỳ dời sang ngày đi làm. Nghỉ ngoài phép tự trừ vào định mức giờ của tháng.</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <select aria-label="Người nghỉ" value={d.eid} onChange={e => setD({ ...d, eid: e.target.value })} style={s}><option value="">— Chọn người —</option>{people.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
        <span style={{ fontSize: 12.5 }}>từ</span><div style={{ minWidth: 200 }}><ViDate value={d.from} onChange={e => setD(x => ({ ...x, from: e.target.value, to: x.to < e.target.value ? e.target.value : x.to }))} style={s} /></div>
        <span style={{ fontSize: 12.5 }}>đến</span><div style={{ minWidth: 200 }}><ViDate value={d.to} onChange={e => setD(x => ({ ...x, to: e.target.value }))} style={s} /></div>
        <select aria-label="Loại nghỉ" value={d.kind} onChange={e => setD({ ...d, kind: e.target.value })} style={{ ...s, maxWidth: "100%" }}>{Object.entries(LEAVE_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <button disabled={busy} onClick={add} style={{ padding: "6px 12px", border: "none", borderRadius: 6, background: "#4f46e5", color: "#fff", fontSize: 12.5, cursor: "pointer" }}>+ Thêm lịch nghỉ</button>
      </div>
      {list.map(l => (
        <div key={l.id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5, padding: "4px 0" }}>
          <span><b>{ids.get(l.eid)}</b>: {fmtDate(l.from)}{l.to !== l.from ? ` đến ${fmtDate(l.to)}` : ""} · {l.kind === "ngoai" ? "Ngoài phép" : "Phép năm"}</span>
          <button onClick={() => onRemove(l)} aria-label={`Xóa lịch nghỉ của ${ids.get(l.eid)}`} style={{ border: "1px solid #fca5a5", background: "#fff", color: "#b91c1c", borderRadius: 5, padding: "2px 7px", fontSize: 11.5, cursor: "pointer" }}>Xóa</button>
        </div>
      ))}
    </div>
  );
}
