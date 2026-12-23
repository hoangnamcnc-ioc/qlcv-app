import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createSession } from "../deploy/api-server/session.js";
import { withToken, sessionExpired, openSession } from "./session.js";
import { isInternalUrl, yearOptions } from "./helpers.js";

const mkRes = () => { const r = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } }; return r; };
const call = async (h, method, body) => { const r = mkRes(); await h({ method, body, headers: { "x-forwarded-for": "10.0.0.1" } }, r); return r; };

test("cấp thẻ vai trò anon, đúng chữ ký; sai 5 lần thì khóa 10 phút riêng tài khoản đó", async () => {
  let t = 1e12;
  const h = createSession({ jwtSecret: "s", now: () => t, login: async (u, p) => (p === "đúng" ? { id: "u1", role: "admin" } : null) });
  const ok = await call(h, "POST", { username: "a", password: "đúng" });
  assert.equal(ok.code, 200);
  const [a, b, sig] = ok.body.token.split(".");
  assert.equal(sig, crypto.createHmac("sha256", "s").update(`${a}.${b}`).digest("base64url"));
  const pl = JSON.parse(Buffer.from(b, "base64url"));
  assert.deepEqual([pl.role, pl.uid, pl.exp - pl.iat], ["anon", "u1", 7 * 86400]);
  for (let i = 0; i < 5; i++) assert.equal((await call(h, "POST", { username: "a", password: "x" })).code, 401);
  assert.equal((await call(h, "POST", { username: "a", password: "đúng" })).code, 429);
  assert.equal((await call(h, "POST", { username: "b", password: "đúng" })).code, 200);
  t += 600001;
  assert.equal((await call(h, "POST", { username: "a", password: "đúng" })).code, 200);
});
test("giao diện gắn thẻ đúng nơi; máy chủ không có chức năng phiên thì không bắt đăng nhập lại", async () => {
  const mem = {}; globalThis.sessionStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }, removeItem: k => { delete mem[k]; } };
  const real = globalThis.fetch, reply = (status, obj, type = "application/json") => async () => ({ status, headers: new Headers({ "content-type": type }), json: async () => obj });
  try {
    globalThis.fetch = reply(200, null, "text/html"); assert.equal(await sessionExpired(), false);
    globalThis.fetch = reply(200, { enabled: true }); assert.equal(await sessionExpired(), true);
    globalThis.fetch = reply(200, { ok: true, token: "T", exp: Date.now() / 1000 + 999 }); await openSession("a", "b");
    assert.equal(await sessionExpired(), false);
    const seen = []; const f = withToken("http://h", async (u, i) => { seen.push(new Headers(i?.headers).get("authorization")); });
    await f("http://h/rest/v1/tasks", { headers: { Authorization: "Bearer K" } }); await f("http://khac/rest/v1/x", { headers: { Authorization: "Bearer K" } });
    assert.deepEqual(seen, ["Bearer T", "Bearer K"]);
  } finally { globalThis.fetch = real; delete globalThis.sessionStorage; }
});
test("tệp trên máy chủ nội bộ không gửi qua trình xem của Google; danh sách năm tự nối dài", () => {
  assert.deepEqual(["http://172.16.105.24/a.docx", "https://qlcv.lan/a", "http://qlcv-server/a", "https://qlcv.vn/a", "https://x.supabase.co/a"].map(u => isInternalUrl(u, "qlcv.vn")), [true, true, true, true, false]);
  assert.deepEqual(yearOptions(2026, new Date(2027, 1, 1)), [2026, 2027, 2028]);
});
test("máy chủ lỗi khi cấp thẻ thì không bắt đăng nhập lặp lại; thẻ hết hạn thì báo lỗi thay vì ghi không thẻ", async () => {
  const mem = {}; globalThis.sessionStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }, removeItem: k => { delete mem[k]; } };
  const real = globalThis.fetch;
  try {
    globalThis.fetch = async (u, i) => ({ status: i?.method === "POST" ? 500 : 200, headers: new Headers({ "content-type": "application/json" }), json: async () => ({ enabled: true }) });
    assert.equal(await openSession("a", "b"), false); assert.equal(await sessionExpired(), false);
    mem.qlcv_session = JSON.stringify({ token: "x", exp: 1 });
    let sent = 0; const f = withToken("http://h", async () => { sent++; });
    assert.equal((await f("http://h/rest/v1/tasks")).status, 401); assert.equal(sent, 0);
    await f("http://h/rest/v1/rpc/login"); assert.equal(sent, 1);
  } finally { globalThis.fetch = real; }
});
