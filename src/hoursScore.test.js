import test from "node:test";
import assert from "node:assert/strict";
import { staffTrial, managerTrial, hoursAdjusted } from "./hoursScore.js";
const perf = { perfScore: 95, breakdown: { evalPct: 97.5, common: 27, evalWeight: 70 } };
const h = (hours, norm = 157.3) => ({ hours, norm, estimatedPct: 0 });
test("làm ít giờ thì điểm giảm, đủ giờ chuẩn thì giữ nguyên, vượt giờ không cộng thêm", () => {
  assert.deepEqual([4, 63, 100, 126, 300].map(x => staffTrial(perf, h(x), h(x)).trial), [29, 61, 81, 95, 95]);
  assert.equal(staffTrial(perf, h(300), h(300)).official, 95);
});
test("phân biệt thiếu vì chưa được giao với thiếu vì chưa làm xong", () => {
  assert.equal(staffTrial(perf, h(50), h(50)).cause, "assign");
  assert.equal(staffTrial(perf, h(160), h(50)).cause, "finish");
  assert.equal(staffTrial(perf, h(160), h(130)).cause, "");
});
test("nghỉ thì giảm giờ chuẩn; nghỉ cả tháng không bị phạt; đổi mốc", () => {
  assert.equal(staffTrial(perf, h(63, 78.7), h(63, 78.7)).trial, 95);
  assert.equal(staffTrial(perf, h(0, 0), h(0, 0)).ratio, 1);
  assert.ok(staffTrial(perf, h(126), h(126), 100).trial < 95);
});
test("chưa có tiêu chí chung thì tạm tính; chưa có việc thì không có điểm", () => {
  assert.equal(hoursAdjusted({ evalPct: 90, common: null }, 0.5), 45);
  assert.equal(staffTrial({ perfScore: 0, breakdown: null }, h(0), h(0)).trial, null);
});
test("lãnh đạo phòng: theo mức giao đủ việc của nhân viên", () => {
  const rows = [staffTrial(perf, h(160), h(20)), staffTrial(perf, h(0), h(0))];
  const m = managerTrial(perf, rows);
  assert.equal(m.ratio, 0.5); assert.equal(m.enough, 1); assert.equal(m.trial, 61);
  assert.equal(managerTrial(perf, []).trial, 95);
});
