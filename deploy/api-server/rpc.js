// Cửa kiểm soát cho /rest/v1/rpc/*: mọi hàm CSDL nhận mật khẩu (login, change_password, admin_*, ...) đều bị giới hạn số lần thử sai.
// Caddy chuyển /rest/v1/rpc/* tới đây, phần còn lại của /rest/v1 đi thẳng PostgREST.
import { clientIp, LOCKED } from "./limiter.js";
const PASS = ["p_password", "p_pass", "p_admin_pass", "p_current"], USER = ["p_username", "p_user", "p_admin_user"];
const HEADERS = ["authorization", "apikey", "content-type", "accept", "prefer", "accept-profile", "content-profile", "x-client-info"];
export function createRpc({ base, limiter, realFetch = (...a) => fetch(...a) }) {
  const root = base.replace(/\/$/, "");
  return async (req, res, url, raw) => {
    const json = (code, message) => { res.statusCode = code; res.setHeader("content-type", "application/json; charset=utf-8"); res.end(JSON.stringify({ code: "QLCV" + code, message, details: null, hint: null })); };
    const fn = /^\/rest\/v1\/rpc\/([A-Za-z0-9_]+)$/.exec(url.pathname)?.[1];
    if (!fn) return json(404, "Không có hàm này");
    if (req.method !== "POST") return json(405, "Dùng POST");
    if ([...url.searchParams.keys()].some(k => k.startsWith("p_"))) return json(400, "Tham số phải nằm trong thân yêu cầu");
    let body; try { body = JSON.parse(raw || "{}"); } catch { return json(400, "Nội dung không hợp lệ"); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return json(400, "Nội dung không hợp lệ");
    let done = null;
    if (fn === "login" || PASS.some(k => k in body)) {
      done = limiter.take(clientIp(req), body[USER.find(k => k in body)] ?? "");
      if (!done) return json(429, LOCKED);
    }
    const headers = Object.fromEntries(HEADERS.filter(h => req.headers[h]).map(h => [h, req.headers[h]]));
    headers["content-type"] = "application/json"; // thân đã đọc như JSON; không cho gửi kiểu khác để lách bộ đếm
    let r, text;
    try { r = await realFetch(root + url.pathname + url.search, { method: "POST", headers, body: JSON.stringify(body) }); text = await r.text(); }
    catch (e) { done?.(); throw e; }
    if (done) {
      const wrong = r.ok ? (fn === "login" ? /^\s*(\[\s*\]|null)?\s*$/.test(text) : fn === "change_password" && text.trim() === "false") : /Sai (mật khẩu|tài khoản)/.test(text);
      if (!wrong) done({ reset: r.ok });
    }
    res.statusCode = r.status;
    for (const h of ["content-type", "content-range", "preference-applied"]) if (r.headers.get(h)) res.setHeader(h, r.headers.get(h));
    res.setHeader("cache-control", "no-store");
    res.end([204, 304].includes(r.status) ? undefined : text);
  };
}
