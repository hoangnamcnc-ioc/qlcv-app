// QUÊN MẬT KHẨU — /api/password. Một cơ chế duy nhất: MÃ DÙNG MỘT LẦN rồi người dùng tự đặt mật khẩu mới (quản trị không biết mật khẩu).
//   request: máy chủ có cấu hình thư và tài khoản có thư → gửi mã 15 phút; luôn ghi vào danh sách chờ để quản trị cấp mã tay.
//   issue  : quản trị (nhập lại mật khẩu) lấy mã 24 giờ để đọc cho người dùng.      reset: nhập mã + mật khẩu mới.
// Câu trả lời của "request" luôn giống nhau, không cho biết tài khoản có tồn tại hay không. Chỉ lưu mã đã băm.
import crypto from "node:crypto";
import fs from "node:fs";
import { createLimiter, clientIp, LOCKED } from "./limiter.js";
import { verifyJwt, tokenOf } from "./session.js";
import { isWeakPassword } from "../../src/passwordPolicy.js";

const MIN = 60000, DAY = 1440 * MIN;
export const hashPassword = p => "h$" + crypto.createHash("sha256").update(p, "utf8").digest("hex"); // khớp hàm login của CSDL

export function usersViaRest({ base, key }) {
  const url = base.replace(/\/$/, "") + "/rest/v1/users", headers = { apikey: key, Authorization: "Bearer " + key, "content-type": "application/json" };
  const one = async q => { const r = await fetch(`${url}?select=id,username,full_name,role,email,disabled&${q}&limit=1`, { headers }); if (!r.ok) throw new Error("CSDL trả lỗi " + r.status); return (await r.json())[0] || null; };
  return {
    byName: n => one("username=eq." + encodeURIComponent(n)), byId: id => one("id=eq." + encodeURIComponent(id)),
    setPassword: async (id, pw) => {
      const r = await fetch(`${url}?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", headers: { ...headers, Prefer: "return=representation" }, body: JSON.stringify({ password: hashPassword(pw) }) });
      if (!r.ok || (await r.json()).length !== 1) throw new Error("Chưa đổi được mật khẩu trong CSDL");
    },
  };
}

export function createPassword({ jwtSecret, users, login, limiter, mail, file, now = () => Date.now() }) {
  let st = { codes: {}, pending: {} };
  try { if (file) st = { ...st, ...JSON.parse(fs.readFileSync(file, "utf8")) }; } catch { /* chưa có tệp */ }
  const save = () => { if (file) try { fs.writeFileSync(file, JSON.stringify(st), { mode: 0o600 }); } catch (e) { console.error("password: chưa lưu được tệp", String(e?.message || e)); } };
  const asks = createLimiter({ now, windowMs: 60 * MIN, perUser: 3, perIp: 20 }); // xin mã: 3 lần/giờ/tài khoản
  const mailed = new Map(); // chặn gửi dồn thư tới một người dù xin từ nhiều địa chỉ
  const mac = (uid, code) => crypto.createHmac("sha256", jwtSecret).update(`pw|${uid}|${code}`).digest("hex");
  const newCode = (uid, kind, ttl) => {
    const code = String(crypto.randomInt(0, 1e8)).padStart(8, "0");
    st.codes[`${kind}|${uid}`] = { h: mac(uid, code), exp: now() + ttl, tries: 0 }; save();
    return code;
  };
  const clean = () => {
    for (const [k, c] of Object.entries(st.codes)) if (c.exp < now()) delete st.codes[k];
    for (const [k, p] of Object.entries(st.pending)) if (p.at < now() - 7 * DAY) delete st.pending[k];
  };
  const admin = async req => {
    const uid = verifyJwt(tokenOf(req), jwtSecret, now())?.uid; if (!uid) return null;
    const u = await users.byId(uid); return u && !u.disabled && u.role === "admin" ? u : null;
  };
  async function request(username) {
    const u = await users.byName(username);
    if (!u || u.disabled) return;
    clean();
    const sent = (mailed.get(u.id) || []).filter(t => now() - t < 60 * MIN); let ok = false;
    if (u.email && mail.ready() && sent.length < 3) {
      mailed.set(u.id, [...sent, now()]);
      const code = newCode(u.id, "mail", 15 * MIN), text = `Mã đặt lại mật khẩu QLCV của tài khoản ${u.username}: ${code}\nMã dùng một lần, hết hạn sau 15 phút.\nNếu bạn không yêu cầu, hãy bỏ qua thư này và không đưa mã cho ai.`;
      const r = await mail.send({ to: u.email, subject: "Mã đặt lại mật khẩu QLCV", text, html: `<pre style="font:15px system-ui">${text.replace(/[<&]/g, c => (c === "<" ? "&lt;" : "&amp;"))}</pre>` });
      ok = !!r.ok; if (!ok) console.error("password: chưa gửi được thư", r.error);
    }
    st.pending[u.id] = { username: u.username, name: u.full_name || "", at: now(), mailed: ok }; save();
  }
  return async (req, res) => {
    res.setHeader?.("cache-control", "no-store");
    const bad = (c, error) => res.status(c).json({ ok: false, error });
    if (req.method === "GET") return res.status(200).json({ enabled: true });
    if (req.method !== "POST") return bad(405, "Dùng POST");
    const b = req.body && typeof req.body === "object" ? req.body : {}, ip = clientIp(req), username = String(b.username || "").trim().slice(0, 100);
    if (b.action === "request") {
      if (!username) return bad(400, "Nhập tên đăng nhập");
      if (!asks.take(ip, username)) return bad(429, "Bạn đã yêu cầu nhiều lần, hãy thử lại sau 1 giờ hoặc liên hệ quản trị");
      request(username).catch(e => console.error("password:", String(e?.message || e))); // không chờ: thời gian trả lời không lộ tài khoản có thật hay không
      return res.status(200).json({ ok: true, mail: mail.ready() });
    }
    if (b.action === "reset") {
      const code = String(b.code || "").replace(/\s/g, ""), pw = String(b.password || "");
      if (!username || !code || !pw) return bad(400, "Nhập đủ tên đăng nhập, mã và mật khẩu mới");
      if (pw.length < 8) return bad(400, "Mật khẩu mới phải có ít nhất 8 ký tự");
      if (isWeakPassword(pw, username)) return bad(400, "Mật khẩu mới quá dễ đoán, hãy chọn mật khẩu khác");
      const done = limiter.take(ip, "ma|" + username);
      if (!done) return bad(429, LOCKED);
      const u = await users.byName(username); clean();
      const key = u && !u.disabled && ["mail", "admin"].map(k => `${k}|${u.id}`).find(k => { const c = st.codes[k]; return c && crypto.timingSafeEqual(Buffer.from(c.h), Buffer.from(mac(u.id, code))); });
      if (!key) {
        if (u) for (const k of ["mail", "admin"]) { const c = st.codes[`${k}|${u.id}`]; if (c && ++c.tries >= 20) delete st.codes[`${k}|${u.id}`]; }
        save(); return bad(400, "Mã không đúng hoặc đã hết hạn");
      }
      const used = st.codes[key]; delete st.codes[key]; // hủy mã TRƯỚC khi đổi: gửi hai yêu cầu cùng lúc cũng chỉ dùng được một lần
      try { await users.setPassword(u.id, pw); } catch (e) { st.codes[key] = used; done(); throw e; }
      delete st.codes["mail|" + u.id]; delete st.codes["admin|" + u.id]; delete st.pending[u.id]; save(); done({ reset: true });
      return res.status(200).json({ ok: true });
    }
    // Phần của quản trị
    const me = await admin(req);
    if (!me) return bad(403, "Chỉ Quản trị viên");
    if (b.action === "list") { clean(); return res.status(200).json({ ok: true, items: Object.entries(st.pending).map(([id, p]) => ({ id, ...p })).sort((x, y) => x.at - y.at) }); }
    if (b.action === "dismiss") { delete st.pending[String(b.id)]; save(); return res.status(200).json({ ok: true }); }
    if (b.action === "issue") {
      const done = limiter.take(ip, me.username);
      if (!done) return bad(429, LOCKED);
      let ok; try { ok = await login(me.username, String(b.admin_password || "")); } catch (e) { done(); throw e; }
      if (!ok || String(ok.id) !== String(me.id)) return bad(401, "Sai mật khẩu quản trị");
      done({ reset: true });
      const u = await users.byId(String(b.id || ""));
      if (!u) return bad(404, "Không tìm thấy tài khoản");
      if (u.disabled) return bad(400, "Tài khoản đang bị khóa");
      clean(); const code = newCode(u.id, "admin", DAY); delete st.pending[u.id]; save();
      return res.status(200).json({ ok: true, code, username: u.username, name: u.full_name });
    }
    return bad(400, "Yêu cầu không hợp lệ");
  };
}
