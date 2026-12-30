// Máy chủ API nhỏ chạy trên VPS — thay các hàm serverless của Vercel (thư mục /api): email nhắc việc, nhắc lịch trực, proxy AI.
// Dùng lại NGUYÊN các file api/*.js (kiểu handler(req, res) của Vercel) qua một lớp tương thích mỏng.
// Chỉ lắng nghe 127.0.0.1 — Caddy chuyển tiếp /api/* tới đây. Biến môi trường nạp từ /etc/qlcv/api.env (systemd EnvironmentFile).
import http from "node:http";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { createStorage } from "./storage.js";
import { createSession, loginViaRest, verifyJwt, tokenOf } from "./session.js";
import { createLimiter } from "./limiter.js";
import { createRpc } from "./rpc.js";
import { createPassword, usersViaRest } from "./password.js";
import { createRecurring, startRecurring } from "./recurring.js";
import { mailConfigured, sendMail } from "../../api/_lib/mail.js";

const PORT = Number(process.env.API_PORT || 3001);
const API_DIR = path.resolve(process.env.API_DIR || new URL("../../api", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const ROUTES = { "/api/daily-digest": "daily-digest.js", "/api/duty-reminder": "duty-reminder.js", "/api/ai-intent": "ai-intent.js", "/api/backup": "backup.js", "/api/restore": "restore.js" };
const cache = new Map();
// Kho file đính kèm (thay Supabase Storage) — cùng giao thức /storage/v1/...
const storage = process.env.JWT_SECRET
  ? createStorage({ dir: process.env.STORAGE_DIR || "/var/lib/qlcv/storage", jwtSecret: process.env.JWT_SECRET, maxBytes: Number(process.env.MAX_UPLOAD_MB || 100) * 1024 * 1024 })
  : null;
// Thẻ phiên đăng nhập (xem session.js)
const dbUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const limiter = createLimiter();
const rpc = dbUrl ? createRpc({ base: dbUrl, limiter }) : null;
const session = process.env.JWT_SECRET && dbUrl && process.env.SUPABASE_SERVICE_KEY
  ? createSession({ jwtSecret: process.env.JWT_SECRET, limiter, login: loginViaRest({ base: dbUrl, key: process.env.SUPABASE_SERVICE_KEY }) })
  : null;
// Quên mật khẩu (xem password.js). Tệp trạng thái nằm trong thư mục kho tệp nhưng tên bắt đầu bằng dấu chấm nên không tải về được qua web
const password = session ? createPassword({
  jwtSecret: process.env.JWT_SECRET, limiter, login: loginViaRest({ base: dbUrl, key: process.env.SUPABASE_SERVICE_KEY }), users: usersViaRest({ base: dbUrl, key: process.env.SUPABASE_SERVICE_KEY }),
  mail: { ready: mailConfigured, send: sendMail }, file: path.join(process.env.STORAGE_DIR || "/var/lib/qlcv/storage", ".password-reset.json"),
}) : null;

async function readBody(req, limit = 1_000_000) {
  if (req.method === "GET" || req.method === "HEAD") return undefined;
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > limit) throw new Error("body quá lớn"); chunks.push(c); }
  const raw = Buffer.concat(chunks).toString("utf8");
  try { return JSON.parse(raw || "{}"); } catch { return raw; }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const file = ROUTES[url.pathname];
  // Lớp tương thích kiểu Vercel: res.status(n).json(obj)
  res.status = n => { res.statusCode = n; return res; };
  res.json = o => { if (!res.headersSent) res.setHeader("content-type", "application/json; charset=utf-8"); res.end(JSON.stringify(o)); return res; };
  if (url.pathname.startsWith("/storage/v1/")) { if (!storage) return res.status(503).json({ error: "Chưa đặt JWT_SECRET" }); return storage(req, res, url); }
  if (url.pathname === "/api/health") return res.status(200).json({ ok: true, time: new Date().toISOString() });
  if (url.pathname === "/api/session" && session) {
    try { req.body = await readBody(req, 10_000); return await session(req, res); }
    catch (e) { console.error(new Date().toISOString(), url.pathname, String(e?.message || e)); return res.status(500).json({ ok: false, error: "Chưa tạo được phiên đăng nhập" }); }
  }
  if (url.pathname === "/api/password" && password) {
    try { req.body = await readBody(req, 10_000); return await password(req, res); }
    catch (e) { console.error(new Date().toISOString(), url.pathname, String(e?.message || e)); return res.status(500).json({ ok: false, error: "Máy chủ gặp lỗi, hãy thử lại" }); }
  }
  if (url.pathname.startsWith("/rest/v1/rpc/") && rpc) {
    try { const c = []; let n = 0; for await (const x of req) { n += x.length; if (n > 10_000_000) throw new Error("body quá lớn"); c.push(x); } return await rpc(req, res, url, Buffer.concat(c).toString("utf8")); }
    catch (e) { console.error(new Date().toISOString(), url.pathname, String(e?.message || e)); if (!res.headersSent) res.status(502).json({ message: "Không gọi được cơ sở dữ liệu" }); return; }
  }
  // Trợ lý AI tốn hạn mức: chỉ người đã đăng nhập (có thẻ phiên) được dùng
  if (url.pathname === "/api/ai-intent" && session && !verifyJwt(tokenOf(req), process.env.JWT_SECRET)?.uid) return res.status(401).json({ slots: null, error: "Cần đăng nhập" });
  if (!file) return res.status(404).json({ ok: false, error: "not found" });
  try {
    req.query = Object.fromEntries(url.searchParams);
    req.body = await readBody(req, url.pathname === "/api/restore" ? 300 * 1024 * 1024 : 1_000_000);
    if (!cache.has(file)) cache.set(file, (await import(pathToFileURL(path.join(API_DIR, file)).href)).default);
    await cache.get(file)(req, res);
    if (!res.writableEnded) res.end();
  } catch (e) {
    console.error(new Date().toISOString(), url.pathname, e);
    if (!res.headersSent) res.status(500).json({ ok: false, error: String((e && e.message) || e).slice(0, 200) }); else res.end();
  }
});
if (dbUrl && process.env.SUPABASE_SERVICE_KEY && process.env.RECURRING !== "off") startRecurring(createRecurring({ base: dbUrl, key: process.env.SUPABASE_SERVICE_KEY }));
server.listen(PORT, "127.0.0.1", () => console.log(`qlcv-api lắng nghe 127.0.0.1:${PORT}, API_DIR=${API_DIR}`));
