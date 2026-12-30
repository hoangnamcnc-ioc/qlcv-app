import test from "node:test";
import assert from "node:assert/strict";
import { isOtherStepApprover, canDeleteTaskOf } from "./approvalRules.js";

const e = { tp: { id: "e1", dept: "A", role: "Trưởng phòng" }, nv: { id: "e3", dept: "A", role: "Nhân viên" } };
const U = (id, role, employee_id) => ({ id, role, employee_id });
const tp = U("u1", "manager", "e1"), pp = U("u2", "deputy_manager", "e2"), nv = U("u3", "staff", "e3"), nv2 = U("u4", "staff", "e4"), gd = U("g", "director", null), tpB = U("u5", "manager", "e5");
const step = { lead_eid: "e3" };
const ask = (user, team, o = {}) => isOtherStepApprover({ user, myDept: user === tpB ? "B" : "A", task: { created_by_id: "u1" }, team, step, lead: e.nv, ...o });

test("tổ trưởng tự chủ trì, không có tổ phó → báo lãnh đạo phòng và người tạo là quản lý", () => {
  const team = [{ eid: "e3", role: "leader" }, { eid: "e4", role: "member" }];
  assert.deepEqual([tp, pp, nv, nv2, gd, tpB].map(u => ask(u, team)), [true, true, false, false, true, false]);
  assert.equal(ask(tpB, team, { task: { created_by_id: "u5" } }), true);
});
test("tổ còn người duyệt được → chỉ báo người đó và Ban Giám đốc", () => {
  const team = [{ eid: "e3", role: "leader" }, { eid: "e4", role: "deputy" }];
  assert.deepEqual([tp, nv, nv2, gd].map(u => ask(u, team)), [false, false, true, true]);
});
test("bước do Trưởng phòng chủ trì: Phó phòng không nhận, Ban Giám đốc nhận", () => {
  const o = { step: { lead_eid: "e1" }, lead: e.tp }, team = [{ eid: "e1", role: "leader" }];
  assert.deepEqual([tp, pp, gd].map(u => ask(u, team, o)), [false, false, true]);
});
test("xóa nhiệm vụ: Trưởng phòng không xóa được việc đã xong hoặc quá hạn", () => {
  const D = "2026-12-24", t = { dept: "A", deadline: "2026-12-30" }, can = (u, x) => canDeleteTaskOf(u, "A", { ...t, ...x }, D);
  assert.equal(can(tp, {}), true);
  assert.equal(can(tp, { deadline: "2026-12-24" }), true);
  assert.equal(can(tp, { deadline: "2026-12-23" }), false);
  assert.equal(can(tp, { completed: true }), false);
  assert.equal(can(tp, { deadline: "2026-12-23", pending_create: true }), true);
  assert.equal(can(tp, { dept: "B" }), false);
  assert.equal(can(pp, {}), false);
  assert.equal(can(gd, { completed: true }), true);
});
