import test from "node:test";
import assert from "node:assert/strict";
import { taskHours, monthNormHours, hoursSummary, excellentHoursCheck } from "./workHours.js";

const cat = new Map([["A", { hours: 30 }], ["B", { hours: null }]]);
test("giờ công lấy từ danh mục, thiếu thì ước tính từ hệ số", () => {
  assert.deepEqual(taskHours({ catalog_code: "A", weight: 18 }, cat), { hours: 30, estimated: false });
  assert.deepEqual(taskHours({ catalog_code: "B", weight: 2 }, cat), { hours: 4, estimated: true });
  assert.deepEqual(taskHours({}, cat), { hours: 2, estimated: true });
});
test("định mức tháng trừ ngày nghỉ ngoài phép, không âm", () => {
  assert.equal(Math.round(monthNormHours(1888) * 10) / 10, 157.3);
  assert.equal(Math.round(monthNormHours(1888, 2) * 10) / 10, 141.3);
  assert.equal(monthNormHours(1888, 40), 0);
});
test("tổng hợp tỷ lệ đáp ứng và mức", () => {
  const r = hoursSummary([{ catalog_code: "A" }, { weight: 45 }], cat, 1888, 0);
  assert.equal(r.hours, 120); assert.equal(r.pct, 76); assert.equal(r.level, "low"); assert.equal(r.estimatedPct, 75);
  assert.equal(hoursSummary([], cat, 1888, 40).pct, null);
});
test("điều kiện khối lượng cho mức Xuất sắc: cộng dồn các tháng, 0 = tắt", () => {
  const months = [{ hours: 150, norm: 157.3, estimatedPct: 100 }, { hours: 50, norm: 157.3, estimatedPct: 0 }];
  assert.deepEqual(excellentHoursCheck(months, 80), { pct: 64, ok: false, minPct: 80, estimatedPct: 75 });
  assert.equal(excellentHoursCheck(months, 60).ok, true);
  assert.equal(excellentHoursCheck(months, 0), null);
  assert.equal(excellentHoursCheck([], 80), null);
});
