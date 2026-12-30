import test from "node:test";
import assert from "node:assert/strict";
import { createPassword, hashPassword } from "../deploy/api-server/password.js";
import { createLimiter } from "../deploy/api-server/limiter.js";
import { signJwt } from "../deploy/api-server/session.js";

const tick = () => new Promise(r => setTimeout(r, 5));
const mk = ({ mailReady = true, mailOk = true } = {}) => {
  let t = 1.8e12; const mails = [], set = [];
  const list = [{ id: "a", username: "admin", full_name: "QT", role: "admin" }, { id: "n", username: "nv", full_name: "NV", role: "staff", email: "nv@x.vn" }, { id: "k", username: "khoa", role: "staff", email: "k@x.vn", disabled: true }, { id: "m", username: "khongthu", role: "staff" }];
  const now = () => t, h = createPassword({ jwtSecret: "s", now, limiter: createLimiter({ now }), login: async (u, p) => (u === "admin" && p === "pa" ? list[0] : null),
    users: { byName: async n => list.find(u => u.username === n) || null, byId: async i => list.find(u => u.id === i) || null, setPassword: async (id, pw) => { set.push([id, pw]); } },
    mail: { ready: () => mailReady, send: async m => { mails.push(m); return { ok: mailOk }; } } });
  const call = async (body, { ip = "1", uid } = {}) => {
    const r = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
    await h({ method: "POST", body, headers: { "x-forwarded-for": ip, ...(uid ? { authorization: "Bearer " + signJwt({ role: "anon", uid }, "s") } : {}) } }, r); await tick(); return r;
  };
  return { call, mails, set, skip: ms => { t += ms; } };
};
const codeOf = m => /: (\d{8})/.exec(m.text)[1];

test("băm mật khẩu khớp hàm login của CSDL", () => assert.equal(hashPassword("abc123"), "h$6ca13d52ca70c883e0f0bb101e425a89e8624de51db2d2392593af6a84118090"));
test("xin mã qua thư rồi đặt mật khẩu mới; mã chỉ dùng một lần và hết hạn sau 15 phút", async () => {
  const x = mk(); await x.call({ action: "request", username: "nv" });
  const code = codeOf(x.mails[0]), body = { action: "reset", username: "nv", code, password: "Matkhau#moi1" };
  assert.equal((await x.call({ ...body, password: "abc" })).code, 400); assert.equal((await x.call({ ...body, password: "12345678" })).code, 400);
  const two = await Promise.all([x.call(body), x.call(body)]); assert.deepEqual(two.map(r => r.code).sort(), [200, 400]);
  assert.deepEqual(x.set, [["n", "Matkhau#moi1"]]);
  await x.call({ action: "request", username: "nv" }); x.skip(16 * 60000);
  assert.equal((await x.call({ ...body, code: codeOf(x.mails[1]) })).code, 400);
});
test("trả lời giống nhau dù tài khoản có thật, không có, bị khóa hay chưa khai thư", async () => {
  const x = mk(), r = []; for (const u of ["nv", "khongco", "khoa", "khongthu"]) r.push(JSON.stringify((await x.call({ action: "request", username: u })).body));
  assert.equal(new Set(r).size, 1); assert.equal(x.mails.length, 1);
  assert.deepEqual((await x.call({ action: "list" }, { uid: "a" })).body.items.map(i => i.username).sort(), ["khongthu", "nv"]);
});
test("dò mã bị chặn; mã của người này không dùng cho người khác", async () => {
  const x = mk(); await x.call({ action: "request", username: "nv" }); const code = codeOf(x.mails[0]);
  assert.equal((await x.call({ action: "reset", username: "khongthu", code, password: "Matkhau#moi1" }, { ip: "9" })).code, 400);
  for (let i = 0; i < 5; i++) assert.equal((await x.call({ action: "reset", username: "nv", code: "x" + i, password: "Matkhau#moi1" })).code, 400);
  assert.equal((await x.call({ action: "reset", username: "nv", code, password: "Matkhau#moi1" })).code, 429);
  for (let i = 0; i < 20; i++) await x.call({ action: "reset", username: "nv", code: "y" + i, password: "Matkhau#moi1" }, { ip: "ip" + i });
  assert.equal((await x.call({ action: "reset", username: "nv", code, password: "Matkhau#moi1" }, { ip: "sach" })).code, 400);
  assert.equal(x.set.length, 0);
});
test("không gửi quá 3 thư mỗi giờ cho một người dù xin từ nhiều nơi", async () => {
  const x = mk(); for (let i = 0; i < 8; i++) await x.call({ action: "request", username: "nv" }, { ip: "i" + i }); assert.equal(x.mails.length, 3);
});
test("chỉ quản trị xem được danh sách và cấp mã, phải nhập đúng mật khẩu quản trị", async () => {
  const x = mk({ mailReady: false }); await x.call({ action: "request", username: "khongthu" });
  for (const o of [{}, { uid: "n" }, { uid: "la" }]) { assert.equal((await x.call({ action: "list" }, o)).code, 403); assert.equal((await x.call({ action: "issue", id: "a", admin_password: "pa" }, o)).code, 403); }
  assert.equal((await x.call({ action: "issue", id: "m", admin_password: "sai" }, { uid: "a" })).code, 401);
  const r = await x.call({ action: "issue", id: "m", admin_password: "pa" }, { uid: "a" }); assert.match(r.body.code, /^\d{8}$/);
  assert.equal((await x.call({ action: "list" }, { uid: "a" })).body.items.length, 0);
  assert.equal((await x.call({ action: "reset", username: "khongthu", code: r.body.code, password: "Matkhau#moi1" })).code, 200);
});
