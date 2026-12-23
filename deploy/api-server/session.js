// PHIÊN ĐĂNG NHẬP có chữ ký: kiểm tra mật khẩu bằng hàm login của CSDL rồi cấp thẻ JWT (ký bằng JWT_SECRET, cùng khóa với PostgREST).
// Thẻ giữ vai trò CSDL "anon" (đúng các quyền cột/bảng hiện có) và thêm mã tài khoản (uid) để CSDL biết AI đang ghi —
// dùng cho bước khóa quyền ghi (deploy/db/khoa-quyen-ghi.sh). GET /api/session → { enabled: true }.
import crypto from "node:crypto";

const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
export const signJwt = (payload, secret) => {
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}`;
  return `${body}.${crypto.createHmac("sha256", secret).update(body).digest("base64url")}`;
};

export const loginViaRest = ({ base, key }) => async (username, password) => {
  const r = await fetch(`${base.replace(/\/$/, "")}/rest/v1/rpc/login`, { method: "POST", headers: { apikey: key, Authorization: "Bearer " + key, "content-type": "application/json" }, body: JSON.stringify({ p_username: username, p_password: password }) });
  if (!r.ok) throw new Error("CSDL trả lỗi " + r.status);
  const d = await r.json(); const u = Array.isArray(d) ? d[0] : d;
  return u?.id ? u : null;
};

export function createSession({ jwtSecret, login, days = 7, now = () => Date.now() }) {
  const fails = new Map(), WINDOW = 600000, MAX = 5;
  return async (req, res) => {
    res.setHeader?.("cache-control", "no-store");
    if (req.method === "GET") return res.status(200).json({ enabled: true });
    if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Dùng POST" });
    const username = String(req.body?.username || "").trim(), password = String(req.body?.password || "");
    if (!username || !password) return res.status(400).json({ ok: false, error: "Thiếu tên đăng nhập hoặc mật khẩu" });
    // Đếm theo tài khoản + địa chỉ: người khác cùng mạng gõ sai không khóa lây
    const ip = String(req.headers?.["x-forwarded-for"] || req.socket?.remoteAddress || "?").split(",")[0].trim();
    const k = `${ip}|${username.toLowerCase()}`, t = now();
    if (fails.size > 5000) for (const [kk, v] of fails) if (v.every(x => t - x >= WINDOW)) fails.delete(kk);
    const f = (fails.get(k) || []).filter(x => t - x < WINDOW);
    if (f.length >= MAX) return res.status(429).json({ ok: false, error: "Sai quá nhiều lần, thử lại sau 10 phút" });
    const u = await login(username, password);
    if (!u) { fails.set(k, [...f, t]); return res.status(401).json({ ok: false, error: "Sai tên đăng nhập hoặc mật khẩu" }); }
    fails.delete(k);
    const iat = Math.floor(t / 1000), exp = iat + days * 86400;
    return res.status(200).json({ ok: true, exp, token: signJwt({ role: "anon", uid: String(u.id), iat, exp }, jwtSecret) });
  };
}
