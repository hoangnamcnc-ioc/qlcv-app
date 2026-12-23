import { test } from "node:test";
import assert from "node:assert/strict";
import { makeUsername, accountRoleFor } from "./accountName.js";

test("tên đăng nhập: tên + chữ đầu họ đệm, không dấu, tránh trùng", () => {
  assert.equal(makeUsername("Nguyễn Vinh Quang"), "quangnv");
  assert.equal(makeUsername("H'Lisa Bya"), "byah");
  assert.equal(makeUsername("Đỗ Thị Đào"), "daodt");
  assert.equal(makeUsername("Nguyễn Văn Quang", ["quangnv", "QuangNV2"]), "quangnv3");
});

test("vai trò tài khoản theo chức vụ, không tự cấp admin", () => {
  assert.equal(accountRoleFor("Phó Giám đốc", "BGĐ"), "director");
  assert.equal(accountRoleFor("Trưởng phòng", "HCTH"), "manager_hcth");
  assert.equal(accountRoleFor("Trưởng phòng", "HTNTS"), "manager");
  assert.equal(accountRoleFor("Bảo vệ", "HCTH"), "staff");
});
