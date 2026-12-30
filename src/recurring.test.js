import test from "node:test";
import assert from "node:assert/strict";
import { dueTemplates, planTemplate } from "./recurring.js";
import { isOnLeave, leaveByMonth, mergeLeave, leaveProblem, dailyInLeave } from "./leaveDates.js";
import { createRecurring } from "../deploy/api-server/recurring.js";

const daily = { id: "r1", title: "Trực", dept: "HCTH", eid: "e3", frequency: "daily", active: true, next_date: "2026-12-20", last_created: "", catalog_code: "A", qty: 3, created_by_id: "u1", created_by: "TP" };
const cat = [{ code: "A", coef: 2 }];
const leaves = [{ id: "l", eid: "e3", from: "2026-12-29", to: "2026-12-30", kind: "ngoai" }];

test("việc hằng ngày: hạn ngày làm việc kế tiếp, không tạo bù, mang theo số lượng", () => {
  const { task, patch } = planTemplate(daily, { todayStr: "2026-12-25", catalog: cat }); // thứ Sáu
  assert.equal(task.deadline, "2026-12-28"); assert.equal(task.id, "t_r1_2026-12-25"); assert.equal(task.qty, 3); assert.equal(task.weight, 2);
  assert.deepEqual(patch, { next_date: "2026-12-26", last_created: "2026-12-25" });
  assert.equal("qty" in planTemplate({ ...daily, qty: undefined }, { todayStr: "2026-12-25" }).task, false); // CSDL chưa có cột
});
test("không tạo vào cuối tuần, ngày lễ, ngày nghỉ; hạn né ngày nghỉ", () => {
  assert.equal(planTemplate(daily, { todayStr: "2026-12-26" }).task, null);
  assert.equal(planTemplate(daily, { todayStr: "2026-12-25", holidays: ["2026-12-25"] }).task, null);
  const off = planTemplate(daily, { todayStr: "2026-12-29", leaves });
  assert.equal(off.task, null); assert.equal(off.patch.next_date, "2026-12-30");
  assert.equal(planTemplate(daily, { todayStr: "2026-12-28", leaves }).task.deadline, "2026-12-31");
  assert.ok(planTemplate({ ...daily, eid: "e2" }, { todayStr: "2026-12-29", leaves }).task);
  const wk = planTemplate({ ...daily, frequency: "weekly", deadline_days: 1 }, { todayStr: "2026-12-29", leaves });
  assert.equal(wk.task.deadline, "2026-12-31");
});
test("mẫu đến kỳ: đang chạy, đến ngày, hôm nay chưa tạo", () => {
  assert.deepEqual(dueTemplates([daily, { ...daily, active: false }, { ...daily, next_date: "2027-01-01" }, { ...daily, last_created: "2026-12-25" }], "2026-12-25").length, 1);
});
test("lịch nghỉ: chỉ nghỉ ngoài phép trừ định mức, bỏ cuối tuần/lễ, không đếm trùng", () => {
  assert.ok(isOnLeave(leaves, "e3", "2026-12-30") && !isOnLeave(leaves, "e3", "2026-12-31") && !isOnLeave(null, "e3", "2026-12-30"));
  const m = leaveByMonth([{ eid: "e3", from: "2026-12-30", to: "2027-01-05", kind: "ngoai" }, { eid: "e3", from: "2026-12-31", to: "2026-12-31", kind: "ngoai" }, { eid: "e2", from: "2026-12-30", to: "2026-12-30", kind: "phep" }], ["2027-01-01"]);
  assert.deepEqual(m, { "2026-12": { e3: 2 }, "2027-01": { e3: 2 } });
  assert.deepEqual(mergeLeave({ "2026-12": { e3: 1, e1: 4 } }, m), { "2026-12": { e3: 2, e1: 4 }, "2027-01": { e3: 2 } });
  assert.ok(leaveProblem({ eid: "e3", from: "2026-12-30", to: "2026-12-29" }) && leaveProblem({}) && !leaveProblem(leaves[0]));
});
test("chỉ miễn việc hằng ngày chưa xong nằm trong ngày nghỉ", () => {
  const t = { eid: "e3", is_daily: true, created: "2026-12-29", deadline: "2026-12-30" };
  assert.equal(dailyInLeave([t, { ...t, completed: true }, { ...t, is_daily: false }, { ...t, eid: "e1" }, { ...t, created: "2026-12-20", deadline: "2026-12-21" }], leaves[0]).length, 1);
});
test("máy chủ tạo việc định kỳ: một lần mỗi ngày, trùng mã không lỗi, lỗi ghi thì lượt sau thử lại", async () => {
  const db = { recurring_templates: [{ ...daily }, { ...daily, id: "r2", eid: "e9" }, { ...daily, id: "r3", eid: "e8" }], tasks: [{ id: "t_r2_2026-12-29" }], app_config: [{ key: "leave_dates", value: JSON.stringify(leaves) }], kpi_catalog: cat };
  let broken = true;
  const fetchFn = async (u, o = {}) => {
    const url = new URL(u), tb = url.pathname.split("/").pop(), R = (status, b) => ({ ok: status < 300, status, json: async () => b, text: async () => "" });
    if (o.method === "POST") { const t = JSON.parse(o.body); if (t.eid === "e8" && broken) return R(500); if (db.tasks.some(x => x.id === t.id)) return R(409); db.tasks.push(t); return R(201); }
    if (o.method === "PATCH") { Object.assign(db[tb].find(x => x.id === url.searchParams.get("id").slice(3)), JSON.parse(o.body)); return R(204); }
    return R(200, structuredClone(db[tb]));
  };
  const run = createRecurring({ base: "http://x", key: "k", fetchFn, log() {} }), at = new Date("2026-12-28T17:30:00Z"); // 00:30 ngày 29 giờ Việt Nam
  assert.deepEqual(await run(at), { created: 0, skipped: 1, failed: 1 }); // e3 nghỉ, r2 đã có, r3 lỗi
  broken = false;
  assert.deepEqual(await run(at), { created: 1, skipped: 0, failed: 0 });
  assert.deepEqual(await run(at), { created: 0, skipped: 0, failed: 0 });
  assert.equal(db.tasks.length, 2);
});
