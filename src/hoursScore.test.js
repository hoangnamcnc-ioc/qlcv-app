import test from "node:test";
import assert from "node:assert/strict";
import { staffTrial, managerTrial, execTrial, hoursAdjusted, monthShares, spreadHours, approvalFactor, monthPace, hoursStatus, remindMark } from "./hoursScore.js";
const perf = { perfScore: 95, eligible: true, breakdown: { evalPct: 97.5, common: 27, evalWeight: 70 } };
const h = (assigned, done = assigned) => ({ assigned, done, estimatedPct: 0, multi: 0 });
const N = 157.3;
test("giao đủ giờ mà làm thiếu thì điểm giảm; đủ giờ giữ nguyên; vượt giờ không cộng", () => {
  assert.deepEqual([4, 63, 100, 126, 300].map(x => staffTrial(perf, h(300, x), N).trial), [29, 61, 81, 95, 95]);
});
test("thiếu giờ vì không được giao: nhân viên không bị trừ nhưng chưa đủ giờ chuẩn", () => {
  const r = staffTrial(perf, h(50), N);
  assert.deepEqual([r.trial, r.cause, r.enough], [95, "assign", false]);
  assert.deepEqual([staffTrial(perf, h(50, 25), N).trial, staffTrial(perf, h(50, 25), N).cause], [61, "both"]);
  assert.equal(staffTrial(perf, h(160, 50), N).cause, "finish");
});
test("ít việc nhưng đủ giờ thì được xếp hạng", () => {
  const p = { ...perf, eligible: false };
  assert.deepEqual([staffTrial(p, h(130), N).eligible, staffTrial(p, h(130), N).byHours, staffTrial(p, h(60), N).eligible], [true, true, false]);
});
test("nghỉ cả tháng không bị phạt; chưa có việc có kết quả thì không có điểm", () => {
  assert.equal(staffTrial(perf, h(0), 0).trial, 95);
  assert.equal(staffTrial({ perfScore: 0, breakdown: null }, h(0), N).trial, null);
  assert.equal(hoursAdjusted({ evalPct: 90, common: null }, 0.5), 45);
});
test("chia giờ theo ngày làm việc từng tháng, tổng luôn bằng 1", () => {
  const s = monthShares("2027-01-18", "2027-03-12"); // 10 + 20 + 10 ngày làm việc
  assert.deepEqual(s, { "2027-01": 0.25, "2027-02": 0.5, "2027-03": 0.25 });
  assert.deepEqual(monthShares(null, "2027-03-12"), { "2027-03": 1 });
  assert.deepEqual(monthShares("2027-03-20", "2027-03-12"), { "2027-03": 1 });
  assert.deepEqual(monthShares("2027-01-30", "2027-02-01"), { "2027-02": 1 });
  assert.equal(monthShares("2027-01-18", "2027-03-12", ["2027-01-18", "2027-01-19"])["2027-01"], 8 / 38);
});
test("việc nhiều tháng: xong thì mỗi tháng nhận phần của mình; đang làm thì theo tiến độ", () => {
  const t = { hours: 80, from: "2027-01-18", deadline: "2027-03-12", done: true, finished: "2027-03-12" };
  assert.deepEqual(["2027-01", "2027-02", "2027-03", "2027-04"].map(m => spreadHours([t], m).done), [20, 40, 20, 0]);
  const run = { ...t, done: false, finished: null, progress: 50 };
  assert.deepEqual(["2027-01", "2027-02", "2027-03"].map(m => spreadHours([run], m).done), [20, 20, 0]);
  assert.equal(spreadHours([{ ...run, waiting: true }], "2027-03").done, 20);
  assert.equal(spreadHours([run], "2027-03").assigned, 20);
});
test("Trưởng phòng chịu phần giao thiếu; Phó phòng thì không; duyệt chậm trừ tối đa 10%", () => {
  const rows = [staffTrial(perf, h(160, 20), N), staffTrial(perf, h(0), N)], ok = { total: 4, slow: 0 };
  assert.deepEqual([managerTrial(perf, rows, ok).trial, managerTrial(perf, rows, ok, false).trial], [61, 95]);
  assert.equal(approvalFactor({ total: 4, slow: 4 }), 0.9); assert.equal(approvalFactor({ total: 0, slow: 0 }), 1);
  assert.equal(managerTrial(perf, [], { total: 4, slow: 4 }).trial, 88);
});
test("Ban Giám đốc: 80% kết quả phòng phụ trách, 20% tỷ lệ nhân viên đủ giờ", () => {
  const on = staffTrial(perf, h(130), N), off = staffTrial(perf, h(10), N);
  const x = execTrial([{ evalPct: 90, staff: [on, off] }, { evalPct: 80, staff: [] }, { evalPct: null, staff: [] }], null);
  assert.deepEqual([x.result, x.trial, x.provisional], [85, 78, true]);
  assert.equal(execTrial([{ evalPct: null, staff: [off] }], null).trial, null);
});
test("phần tháng đã qua tính theo ngày làm việc", () => {
  assert.equal(monthPace("2027-02", "2027-02-15"), 0.5); // 20 ngày làm việc, đã qua 10
  assert.deepEqual([monthPace("2027-01", "2027-02-15"), monthPace("2027-03", "2027-02-15"), monthPace("2027-02", "2027-02-01")], [1, 0, 0]);
  assert.equal(monthPace("2027-02", "2027-02-15", ["2027-02-01", "2027-02-02"]), 8 / 18);
});
test("mức đạt giờ: giữa tháng đạt nửa giờ chuẩn là đúng tiến độ", () => {
  const lv = (done, pace, assigned = 126) => hoursStatus({ done, assigned }, 126, pace).level;
  assert.deepEqual([lv(63, 0.5), lv(40, 0.5), lv(20, 0.5), lv(0, 0.1), lv(126, 0.5), lv(120, 1)], ["on", "slow", "short", "early", "enough", "short"]);
  const s = hoursStatus({ done: 78, assigned: 110 }, 126, 0.7);
  assert.deepEqual([s.left, s.doing, s.needMore, s.pct, s.underAssigned], [48, 32, 16, 62, false]);
  assert.ok(hoursStatus({ done: 40, assigned: 40 }, 126, 0.5).underAssigned);
  assert.ok(!hoursStatus({ done: 0, assigned: 0 }, 0, 0.5).underAssigned); // nghỉ cả tháng
  assert.equal(hoursStatus({ done: 0, assigned: 0 }, 0, 0.5).level, "enough");
});
test("nhắc nhân viên từ ngày 15 và 25, chỉ khi đang chậm", () => {
  assert.deepEqual([remindMark(14, "short"), remindMark(15, "slow"), remindMark(24, "short"), remindMark(28, "slow"), remindMark(28, "on")], [0, 15, 15, 25, 0]);
});
test("giờ chờ duyệt được tách riêng", () => {
  assert.equal(spreadHours([{ hours: 8, deadline: "2027-02-10", waiting: true }, { hours: 4, deadline: "2027-02-11", done: true }], "2027-02").waiting, 8);
});
