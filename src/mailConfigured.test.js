import test from "node:test";
import assert from "node:assert/strict";
import { mailConfigured } from "../api/_lib/mail.js";
test("chỉ có tên máy chủ Gmail mẫu mà chưa có tài khoản gửi thì coi như chưa cấu hình thư", () => {
  const keep = { ...process.env }; const set = o => { for (const k of ["RESEND_API_KEY", "SMTP_HOST", "SMTP_USER"]) delete process.env[k]; Object.assign(process.env, o); return mailConfigured(); };
  try {
    assert.equal(set({}), false); assert.equal(set({ SMTP_HOST: "smtp.gmail.com", SMTP_USER: "" }), false);
    assert.equal(set({ SMTP_HOST: "smtp.gmail.com", SMTP_USER: "a@x.vn" }), true); assert.equal(set({ SMTP_HOST: "mail.noibo.vn" }), true); assert.equal(set({ RESEND_API_KEY: "k" }), true);
  } finally { process.env = keep; }
});
