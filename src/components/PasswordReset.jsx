import { useState, useEffect } from "react";
import { passwordApi, passwordApiReady } from "../session.js";

// Hộp QUÊN MẬT KHẨU ở trang đăng nhập: xin mã → nhập mã + mật khẩu mới.
export function ForgotPassword({ username: initial = "", inp, onDone }) {
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState(0); // 0 đóng · 1 xin mã · 2 nhập mã
  const [f, setF] = useState({ username: "", code: "", next: "", confirm: "" });
  const [msg, setMsg] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { let on = true; passwordApiReady().then(v => on && setReady(v)); return () => { on = false; }; }, []);
  if (!ready) return null;
  const set = k => e => setF(p => ({ ...p, [k]: e.target.value }));
  const go = async fn => { setErr(""); setBusy(true); try { await fn(); } finally { setBusy(false); } };
  const ask = () => go(async () => {
    if (!f.username.trim()) { setErr("Nhập tên đăng nhập"); return; }
    const r = await passwordApi({ action: "request", username: f.username });
    if (!r.ok) { setErr(r.error); return; }
    setMsg((r.mail ? "Nếu tài khoản có khai thư điện tử, mã đã được gửi tới đó (hiệu lực 15 phút). Không nhận được thư thì " : "Yêu cầu đã chuyển tới Quản trị viên. Hãy ") + "liên hệ Quản trị viên để nhận mã."); setStep(2);
  });
  const reset = () => go(async () => {
    if (!f.username.trim() || !f.code.trim() || !f.next) { setErr("Nhập đủ tên đăng nhập, mã và mật khẩu mới"); return; }
    if (f.next !== f.confirm) { setErr("Mật khẩu nhập lại không khớp"); return; }
    const r = await passwordApi({ action: "reset", username: f.username, code: f.code, password: f.next });
    if (!r.ok) { setErr(r.error); return; }
    setStep(0); onDone(f.username.trim());
  });
  const link = { background: "none", border: "none", color: "#4f46e5", cursor: "pointer", fontSize: 13, padding: 4 };
  const row = (k, label, type = "text", more = {}) => <label style={{ fontSize: 12, color: "#6b7280", display: "block" }}>{label}<input type={type} value={f[k]} onChange={set(k)} style={{ ...inp, marginTop: 4 }} {...more} /></label>;
  return (<>
    <button type="button" onClick={() => { setF({ username: initial, code: "", next: "", confirm: "" }); setErr(""); setMsg(""); setStep(1); }} style={{ ...link, alignSelf: "center" }}>Quên mật khẩu?</button>
    {step > 0 && <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 50 }}>
      <form role="dialog" aria-modal="true" aria-label="Quên mật khẩu" onKeyDown={e => e.key === "Escape" && setStep(0)} onSubmit={e => { e.preventDefault(); if (!busy) (step === 1 ? ask : reset)(); }} style={{ background: "#fff", borderRadius: 14, padding: 22, width: "100%", maxWidth: 380, display: "flex", flexDirection: "column", gap: 12, textAlign: "left" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><b style={{ fontSize: 16 }}>🔑 Quên mật khẩu</b><button type="button" aria-label="Đóng" onClick={() => setStep(0)} style={{ ...link, fontSize: 18, color: "#9ca3af" }}>✕</button></div>
        {msg && step === 2 && <div role="status" style={{ fontSize: 13, background: "#eff6ff", color: "#1e40af", borderRadius: 8, padding: "8px 12px", lineHeight: 1.5 }}>{msg}</div>}
        {row("username", "Tên đăng nhập", "text", { autoFocus: step === 1, autoComplete: "username" })}
        {step === 2 && <>
          {row("code", "Mã đặt lại (8 số)", "text", { inputMode: "numeric", autoComplete: "one-time-code", autoFocus: true })}
          {row("next", "Mật khẩu mới (ít nhất 8 ký tự)", "password", { autoComplete: "new-password" })}
          {row("confirm", "Nhập lại mật khẩu mới", "password", { autoComplete: "new-password" })}
        </>}
        {err && <div role="alert" style={{ fontSize: 12.5, color: "#b91c1c", background: "#fee2e2", padding: "8px 12px", borderRadius: 7 }}>{err}</div>}
        <button type="submit" disabled={busy} style={{ padding: 10, background: "#4f46e5", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600 }}>{busy ? "Đang xử lý…" : step === 1 ? "Gửi yêu cầu" : "Đặt mật khẩu mới"}</button>
        <button type="button" onClick={() => { setErr(""); setMsg(""); setStep(step === 1 ? 2 : 1); }} style={link}>{step === 1 ? "Tôi đã có mã" : "Yêu cầu mã khác"}</button>
      </form>
    </div>}
  </>);
}

// Danh sách yêu cầu quên mật khẩu trong hộp Quản lý tài khoản (Quản trị viên)
export function PasswordRequests({ items, users, onIssue, onDismiss }) {
  if (!items?.length) return null;
  const btn = { padding: "4px 10px", borderRadius: 6, fontSize: 12, cursor: "pointer" };
  return (
    <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10, padding: 14, marginBottom: 16 }}>
      <div style={{ fontWeight: 600, fontSize: 13, color: "#92400e", marginBottom: 4 }}>🔑 Yêu cầu quên mật khẩu ({items.length})</div>
      <div style={{ fontSize: 12, color: "#92400e", marginBottom: 8 }}>Gọi điện hoặc gặp trực tiếp để chắc chắn đúng người, rồi mới cấp mã.</div>
      {items.map(r => <div key={r.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "6px 0", borderTop: "1px solid #fef3c7", fontSize: 13 }}>
        <span style={{ flex: 1, minWidth: 160 }}><b>{r.name || r.username}</b> ({r.username})<br /><small style={{ color: "#6b7280" }}>{new Date(r.at).toLocaleString("vi-VN")}{r.mailed ? " · đã gửi mã qua thư" : ""}</small></span>
        <button onClick={() => onIssue((users || []).find(u => u.id === r.id) || { id: r.id, full_name: r.name || r.username })} style={{ ...btn, border: "none", background: "#4f46e5", color: "#fff" }}>Cấp mã</button>
        <button onClick={() => onDismiss(r.id)} style={{ ...btn, border: "1px solid #d1d5db", background: "#fff" }}>Bỏ qua</button>
      </div>)}
    </div>
  );
}
