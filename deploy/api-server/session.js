// PHIÊN ĐĂNG NHẬP có chữ ký: kiểm tra mật khẩu bằng hàm login của CSDL rồi cấp thẻ JWT (ký bằng JWT_SECRET, cùng khóa với PostgREST).
// Thẻ giữ vai trò CSDL "anon" (đúng các quyền cột/bảng hiện có) và thêm mã tài khoản (uid) để CSDL biết AI đang ghi —
// dùng cho bước khóa quyền ghi (deploy/db/khoa-quyen-ghi.sh). GET /api/session → { enabled: true }.
import crypto from "node:crypto";
import { createLimiter, clientIp, LOCKED } from "./limiter.js";

const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
export const signJwt = (payload, secret) => {
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}`;
  return `${body}.${crypto.createHmac("sha256", secret).update(body).digest("base64url")}`;
};

// Trả nội dung thẻ nếu đúng chữ ký và còn hạn, ngược lại null
export const verifyJwt = (tok, secret, now = Date.now()) => {
  const p = String(tok || "").split(".");
  if (p.length !== 3) return null;
  try {
    const sig = crypto.createHmac("sha256", secret).update(`${p[0]}.${p[1]}`).digest(), given = Buffer.from(p[2], "base64url");
    if (sig.length !== given.length || !crypto.timingSafeEqual(sig, given)) return null;
    const pl = JSON.parse(Buffer.from(p[1], "base64url").toString("utf8"));
    return pl.exp && pl.exp < now / 1000 ? null : pl;
  } catch { return null; }
};
export const tokenOf = req => String(req.headers.authorization || "").replace(/^Bearer\s+/i, "") || String(req.headers.apikey || "");

export const loginViaRest = ({ base, key }) => async (username, password) => {
  const r = await fetch(`${base.replace(/\/$/, "")}/rest/v1/rpc/login`, { method: "POST", headers: { apikey: key, Authorization: "Bearer " + key, "content-type": "application/json" }, body: JSON.stringify({ p_username: username, p_password: password }) });
  if (!r.ok) throw new Error("CSDL trả lỗi " + r.status);
  const d = await r.json(); const u = Array.isArray(d) ? d[0] : d;
  return u?.id ? u : null;
};

export function createSession({ jwtSecret, login, days = 7, now = () => Date.now(), limiter = createLimiter({ now }) }) {
  return async (req, res) => {
    res.setHeader?.("cache-control", "no-store");
    if (req.method === "GET") return res.status(200).json({ enabled: true });
    if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Dùng POST" });
    const username = String(req.body?.username || "").trim(), password = String(req.body?.password || "");
    if (!username || !password) return res.status(400).json({ ok: false, error: "Thiếu tên đăng nhập hoặc mật khẩu" });
    // Đếm theo tài khoản + địa chỉ: người khác cùng mạng gõ sai không khóa lây
    const t = now(), done = limiter.take(clientIp(req), username);
    if (!done) return res.status(429).json({ ok: false, error: LOCKED });
    let u; try { u = await login(username, password); } catch (e) { done(); throw e; }
    if (!u) return res.status(401).json({ ok: false, error: "Sai tên đăng nhập hoặc mật khẩu" });
    done({ reset: true });
    const iat = Math.floor(t / 1000), exp = iat + days * 86400;
    return res.status(200).json({ ok: true, exp, token: signJwt({ role: "anon", uid: String(u.id), iat, exp }, jwtSecret) });
  };
}
