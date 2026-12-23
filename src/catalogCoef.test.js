import test from "node:test";
import assert from "node:assert/strict";
import { catalogMap, coefOf, withCoef } from "./catalogCoef.js";
import { staffScore } from "./scoring.js";
import { KPI_DEFAULT } from "./kpiConfig.js";
import { canJudge, isRoutedApprover, canScoreDept, approverName } from "./approvalRules.js";
import { mergeSteps, saveSteps, writeTolerant } from "./dbTolerant.js";

const map = catalogMap([{ code: "A", coef: 9.6 }, { code: "D", coef: 0.2 }]);
test("hệ số chỉ lấy từ Bảng KPI; chưa gắn sản phẩm = 0, không có hệ số tự đặt", () => {
  assert.equal(coefOf("A", map), 9.6);
  assert.equal(withCoef({ id: 1, weight: 1 }, map).weight, 0);
  assert.equal(withCoef({ id: 1, weight: 2.4, catalog_group: "N2" }, map).weight, 0);
  assert.equal(withCoef({ id: 1, weight: 5, catalog_code: "A" }, map).weight, 9.6);
  assert.equal(coefOf("đã xóa", map, 3), 3);
});
test("việc định kỳ theo sản phẩm của mẫu; 'hằng ngày' theo tần suất mẫu chứ không theo hệ số", () => {
  const tpl = new Map([["r1", { frequency: "daily", catalog_code: "A" }], ["r2", { frequency: "weekly", catalog_code: "D" }]]);
  const a = withCoef({ template_id: "r1", weight: 1 }, map, tpl), b = withCoef({ template_id: "r2", weight: 0.2 }, map, tpl);
  assert.deepEqual([a.weight, a.is_daily, b.weight, b.is_daily], [9.6, true, 0.2, false]);
});
test("việc chưa gắn sản phẩm không ảnh hưởng điểm và điều kiện xếp hạng", () => {
  const ok = Array.from({ length: 5 }, () => ({ status: "completed", weight: 2 }));
  assert.equal(staffScore([...ok, { status: "overdue", weight: 0 }], KPI_DEFAULT).perfScore, staffScore(ok, KPI_DEFAULT).perfScore);
  assert.equal(staffScore([...ok.slice(1), { status: "completed", weight: 0 }], KPI_DEFAULT).eligible, false);
});

const tp = { id: "tp", dept: "X", role: "Trưởng phòng" }, pp = { id: "pp", dept: "X", role: "Phó trưởng phòng" }, pp2 = { ...pp, id: "pp2" }, nv = { id: "nv", dept: "X", role: "Nhân viên" };
const uTP = { role: "manager", employee_id: "tp" }, uPP = { role: "deputy_manager", employee_id: "pp" }, uGD = { role: "director" }, uAd = { role: "admin" };
test("không tự duyệt; Phó không duyệt Trưởng hoặc Phó khác", () => {
  assert.deepEqual([canJudge(uTP, tp), canJudge(uTP, pp), canJudge(uTP, nv)], [false, true, true]);
  assert.deepEqual([canJudge(uPP, tp), canJudge(uPP, pp), canJudge(uPP, pp2), canJudge(uPP, nv)], [false, false, false, true]);
  assert.equal(canJudge(uGD, tp), true);
  assert.deepEqual([canScoreDept(uPP, pp, tp), canScoreDept(uTP, tp, pp), canScoreDept(uTP, tp, tp), canScoreDept({ role: "staff" }, nv, pp)], [false, true, false, false]);
});
test("việc tự giao cho mình chuyển lên cấp trên", () => {
  const r = (user, assignee, assigner, employees = [tp, pp, nv]) => isRoutedApprover({ user, userDept: "X", task: {}, assignee, assigner, employees });
  assert.equal(r(uTP, pp, uPP), true); assert.equal(r(uGD, pp, uPP), false);
  assert.equal(r(uGD, tp, uTP), true); assert.equal(r(uPP, tp, uTP), false);
  assert.equal(r(uGD, pp, uPP, [pp, nv]), true); // phòng không có Trưởng
  assert.equal(r(uTP, nv, uPP), false); // giao nhân viên: người giao tự duyệt
  assert.equal(r(uAd, tp, uTP), false); // admin không bị nhắc, vẫn duyệt được
});
test("tên người đang được chờ duyệt", () => {
  const E = [{ id: "a", name: "Trưởng", dept: "X", role: "Trưởng phòng" }, { id: "b", name: "Phó", dept: "X", role: "Phó trưởng phòng" }, { id: "c", name: "NV", dept: "X", role: "Nhân viên" }];
  const U = [{ id: "ua", full_name: "Trưởng", role: "manager", employee_id: "a" }, { id: "ub", full_name: "Phó", role: "deputy_manager", employee_id: "b" }, { id: "uc", full_name: "NV", role: "staff", employee_id: "c" }];
  const n = (eid, by, o = {}) => approverName({ eid, created_by_id: by, dept: "X", ...o }, E, U);
  assert.deepEqual([n("a", "ua"), n("b", "ub"), n("b", "ua"), n("c", "ub"), n("c", "uc", { self_created: true })], ["Ban Giám đốc", "Trưởng", "Trưởng", "Phó", "Trưởng"]);
});
test("cột chưa có trong CSDL thì bỏ cột rồi ghi lại", async () => {
  const run = async r => ("x" in r ? { error: { message: "Could not find the 'x' column of 't' in the schema cache" } } : { error: null });
  assert.deepEqual(await writeTolerant(run, { a: 1, x: 2 }), { error: null, row: { a: 1 } });
  assert.equal((await writeTolerant(async () => ({ error: { message: "khác" } }), { a: 1 })).error.message, "khác");
});
test("hai người cùng sửa các bước: gộp nếu khác bước, báo xung đột nếu cùng bước", async () => {
  const b = [{ a: 1 }, { a: 2 }], s = JSON.stringify;
  assert.deepEqual(mergeSteps(s(b), s([{ a: 9 }, { a: 2 }]), [{ a: 1 }, { a: 5 }]), [{ a: 9 }, { a: 5 }]);
  assert.equal(mergeSteps(s(b), s([{ a: 9 }, { a: 2 }]), [{ a: 7 }, { a: 2 }]), null);
  assert.equal(mergeSteps(s(b), s([...b, { a: 3 }]), [{ a: 7 }, { a: 2 }]), null);
  assert.deepEqual(mergeSteps(null, "[]", [{ a: 1 }]), [{ a: 1 }]);
  let saved = null; const db = { from: () => ({ select: () => ({ eq: async () => ({ data: [{ steps: s(b) }] }) }), update: v => ({ eq: async () => { saved = v.steps; return { error: null }; } }) }) };
  assert.equal((await saveSteps(db, "projects", { id: 1, steps: s(b) }, [{ a: 1 }])).error, null); assert.equal(saved, s([{ a: 1 }]));
});
test("Phó chuyển việc cho chính mình: người giao gốc duyệt", () => {
  const E = [{ id: "a", name: "T", dept: "X", role: "Trưởng phòng" }, { id: "b", name: "P", dept: "X", role: "Phó trưởng phòng" }], U = [{ id: "ua", full_name: "T", role: "manager", employee_id: "a" }, { id: "ub", full_name: "P", role: "deputy_manager", employee_id: "b" }];
  assert.equal(approverName({ eid: "b", dept: "X", created_by_id: "ua", forwarded_by: "P", forwarded_by_id: "ub" }, E, U), "T");
});
