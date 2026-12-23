import { useState } from "react";
import { makeUsername } from "../accountName";
import { deptLabel } from "../constants";

// Danh sách nhân viên (đang làm) chưa có tài khoản đăng nhập → tạo một lượt, tên đăng nhập sửa được.
export default function MissingAccounts({ employees, users, onCreate, saving, inp }) {
  const [open, setOpen] = useState(false);
  const [names, setNames] = useState({}); // tên đăng nhập do admin tự sửa
  const [skip, setSkip] = useState({});   // người không tạo tài khoản

  const linked = new Set((users || []).map(u => u.employee_id).filter(Boolean));
  const missing = (employees || []).filter(e => !e.left_at && !linked.has(e.id));
  if (!missing.length) return null;

  const existing = (users || []).map(u => (u.username || "").toLowerCase());
  const taken = [...existing, ...Object.values(names)];
  const rows = missing.map(emp => {
    let username = names[emp.id];
    if (username === undefined) { username = makeUsername(emp.name, taken); taken.push(username); }
    return { emp, username, on: !skip[emp.id] };
  });
  const chosen = rows.filter(r => r.on);
  const bad = r => r.on && (!r.username || existing.includes(r.username) || chosen.some(o => o !== r && o.username === r.username));

  return (
    <div style={{ border: "1px solid #fde68a", background: "#fffbeb", borderRadius: 10, padding: 12, marginBottom: 16 }}>
      <div onClick={() => setOpen(v => !v)} style={{ display: "flex", justifyContent: "space-between", cursor: "pointer", fontSize: 13, fontWeight: 600, color: "#92400e" }}>
        <span>👥 {missing.length} nhân viên chưa có tài khoản</span><span>{open ? "▲" : "▼ Xem & tạo"}</span>
      </div>
      {open && <>
        <div style={{ maxHeight: 260, overflowY: "auto", marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
          {rows.map(r => (
            <div key={r.emp.id} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="checkbox" checked={r.on} onChange={e => setSkip(s => ({ ...s, [r.emp.id]: !e.target.checked }))} />
              <div style={{ flex: 1, minWidth: 0, fontSize: 12.5 }}><div>{r.emp.name}</div><div style={{ fontSize: 11, color: "#9ca3af" }}>{deptLabel(r.emp.dept)} · {r.emp.role}</div></div>
              <input value={r.username} disabled={!r.on} autoCapitalize="none" spellCheck={false}
                onChange={e => setNames(n => ({ ...n, [r.emp.id]: e.target.value.toLowerCase().replace(/\s/g, "") }))}
                style={{ ...inp, width: 150, flexShrink: 0, borderColor: bad(r) ? "#dc2626" : "#d1d5db" }} />
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10, gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 11.5, color: rows.some(bad) ? "#dc2626" : "#6b7280" }}>{rows.some(bad) ? "Có tên đăng nhập trống hoặc bị trùng (viền đỏ)." : "Mật khẩu mặc định, bắt buộc đổi khi đăng nhập lần đầu."}</span>
          <button disabled={saving || !chosen.length || rows.some(bad)} onClick={() => onCreate(chosen)} style={{ padding: "6px 14px", background: "#4f46e5", color: "#fff", border: "none", borderRadius: 7, fontSize: 12, cursor: "pointer", opacity: saving || !chosen.length || rows.some(bad) ? 0.5 : 1 }}>Tạo {chosen.length} tài khoản</button>
        </div>
      </>}
    </div>
  );
}
