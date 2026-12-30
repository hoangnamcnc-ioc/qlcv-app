import test from "node:test";
import assert from "node:assert/strict";
import { createLimiter } from "../deploy/api-server/limiter.js";
import { createRpc } from "../deploy/api-server/rpc.js";
import { pickBase, localizeFiles, withToken } from "./session.js";

const mk = (reply, opt) => {
  const sent = [], h = createRpc({ base: "http://db", limiter: createLimiter(opt), realFetch: async (u, i) => { sent.push([u, i]); return reply(JSON.parse(i.body)); } });
  const call = async (path, body, { method = "POST", ip = "1.1.1.1" } = {}) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
    await h({ method, headers: { "x-forwarded-for": ip } }, res, new URL("http://x" + path), typeof body === "string" ? body : JSON.stringify(body));
    return res;
  };
  return { call, sent };
};
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

test("gọi thẳng hàm đăng nhập: sai 5 lần bị khóa, kể cả gửi dồn cùng lúc; người khác không bị lây", async () => {
  const { call, sent } = mk(b => json(b.p_password === "đúng" ? [{ id: "u" }] : []));
  const L = "/rest/v1/rpc/login", bad = { p_username: "admin", p_password: "x" };
  const r = await Promise.all(Array.from({ length: 50 }, () => call(L, bad)));
  assert.equal(r.filter(x => x.statusCode === 200).length, 5); assert.equal(sent.length, 5);
  assert.equal((await call(L, { ...bad, p_password: "đúng" })).statusCode, 429);
  assert.equal((await call(L, { p_username: "khac", p_password: "đúng" })).statusCode, 200);
  assert.equal((await call(L, { ...bad, p_password: "đúng" }, { ip: "2.2.2.2" })).statusCode, 200);
});
test("một địa chỉ dò nhiều tài khoản cũng bị chặn; đăng nhập đúng không tốn lượt", async () => {
  const { call } = mk(b => json(b.p_password === "đúng" ? [{ id: "u" }] : []));
  for (let i = 0; i < 100; i++) assert.equal((await call("/rest/v1/rpc/login", { p_username: "a", p_password: "đúng" })).statusCode, 200);
  for (let i = 0; i < 40; i++) await call("/rest/v1/rpc/login", { p_username: "u" + i, p_password: "x" });
  assert.equal((await call("/rest/v1/rpc/login", { p_username: "moi", p_password: "x" })).statusCode, 429);
});
test("các hàm khác nhận mật khẩu cũng bị giới hạn; lỗi không do mật khẩu thì không tính", async () => {
  const a = mk(() => json({ message: "Sai mật khẩu quản trị hoặc không có quyền" }, 400));
  for (let i = 0; i < 5; i++) assert.equal((await a.call("/rest/v1/rpc/admin_reset_password", { p_admin_user: "admin", p_admin_pass: "x" })).statusCode, 400);
  assert.equal((await a.call("/rest/v1/rpc/get_my_email", { p_user: "admin", p_pass: "x" })).statusCode, 429);
  const c = mk(() => json(false)); for (let i = 0; i < 5; i++) await c.call("/rest/v1/rpc/change_password", { p_username: "a", p_current: "x", p_new: "yyyyyyyy" });
  assert.equal((await c.call("/rest/v1/rpc/change_password", { p_username: "a", p_current: "x", p_new: "yyyyyyyy" })).statusCode, 429);
  const d = mk(() => json({ message: "Tên đăng nhập đã tồn tại" }, 400));
  for (let i = 0; i < 9; i++) assert.equal((await d.call("/rest/v1/rpc/admin_upsert_user", { p_admin_user: "admin", p_admin_pass: "đ" })).statusCode, 400);
});
test("không lách được bằng GET, tham số trên địa chỉ hay đường dẫn lạ", async () => {
  const { call, sent } = mk(() => json([]));
  assert.equal((await call("/rest/v1/rpc/login?p_username=a&p_password=b", "", { method: "GET" })).statusCode, 405);
  assert.equal((await call("/rest/v1/rpc/login?p_username=a&p_password=b", {})).statusCode, 400);
  assert.equal((await call("/rest/v1/rpc//login", {})).statusCode, 404);
  assert.equal((await call("/rest/v1/rpc/login", "p_username=a")).statusCode, 400);
  assert.equal(sent.length, 0);
});
test("mở bằng IP công khai thì dữ liệu và tệp đi theo IP công khai; bản dùng tên miền giữ nguyên", async () => {
  const loc = h => ({ protocol: "https:", hostname: h, origin: "https://" + h }), IN = "https://172.16.105.24", OUT = "https://222.255.137.195";
  assert.equal(pickBase(IN, loc("222.255.137.195")), OUT); assert.equal(pickBase(IN, loc("172.16.105.24")), IN);
  assert.equal(pickBase("https://x.supabase.co", loc("qlcv.vercel.app")), "https://x.supabase.co");
  assert.equal(pickBase(IN, { protocol: "http:", hostname: "localhost", origin: "http://localhost:5173" }), IN);
  const p = "/storage/v1/object/public/attachments/a.pdf";
  assert.equal(localizeFiles(IN + p + " " + OUT + "/khac", OUT), OUT + p + " " + OUT + "/khac");
  const f = withToken(OUT, async () => json([{ url: IN + p }]));
  assert.deepEqual(await (await f(OUT + "/rest/v1/tasks")).json(), [{ url: OUT + p }]);
  const g = withToken(OUT, async () => new Response(null, { status: 204 })); assert.equal((await g(OUT + "/rest/v1/tasks")).status, 204);
});
