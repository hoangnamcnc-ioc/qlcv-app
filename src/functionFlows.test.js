import test from "node:test";
import assert from "node:assert/strict";
import { FEATURES, FLOWS, featureRights, flowsFor } from "./functionFlows.js";

const lead = { canCreate: true, canDocs: true, employeeId: "e" };
const R = {
  admin: featureRights({ role: "admin", ...lead, canSeeAll: true, canExec: true }),
  manager: featureRights({ role: "manager", ...lead, canExec: false }),
  staff: featureRights({ role: "staff", canSelfCreate: true, employeeId: "e" }),
};
const ids = r => new Set(flowsFor(r).flatMap(f => f.steps.flatMap(s => s.items.map(i => i.id))));

test("mã chức năng trong sơ đồ đều có khai báo và không chức năng nào bị bỏ quên", () => {
  const used = new Set(FLOWS.flatMap(f => f.steps.flatMap(s => s[2])));
  for (const id of used) assert.ok(FEATURES[id], id);
  assert.deepEqual(Object.keys(FEATURES).filter(id => !used.has(id)), []);
});
test("mỗi vai trò chỉ thấy chức năng được phép", () => {
  const s = ids(R.staff), m = ids(R.manager), a = ids(R.admin);
  for (const x of ["create", "recurring", "users", "documents", "grading", "backup", "activity", "security", "kpi", "profile", "balance", "delegation"]) assert.ok(!s.has(x), x);
  assert.ok(s.has("propose") && s.has("tasks") && s.has("common") && s.has("myProfile"));
  assert.ok(m.has("create") && m.has("documents") && !m.has("users") && !m.has("backup") && !m.has("activity"));
  assert.ok(a.has("users") && a.has("backup") && a.has("security") && !a.has("propose") && !a.has("myProfile"));
});
test("bước đánh số liên tục, không có bước hay quy trình rỗng", () => {
  for (const r of Object.values(R)) for (const f of flowsFor(r)) { assert.ok(f.steps.length); f.steps.forEach((s, i) => { assert.equal(s.n, i + 1); assert.ok(s.items.length); }); }
});
