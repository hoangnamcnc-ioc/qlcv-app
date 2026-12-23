// Kiểm thử công thức KPI theo KHUNG ĐƠN VỊ (scoring.js + kpiFramework.js). Chạy: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { staffScore, managerScore, sumW } from "./scoring.js";
import { KPI_DEFAULT } from "./kpiConfig.js";
import { getStatus } from "./helpers.js";
import { frameworkScore, roundTotal, commonFinal, COMMON_SECTIONS, difficultyCoef, gradeFor } from "./kpiFramework.js";

const mk = (n, status, extra = {}) => Array.from({ length: n }, () => ({ status, weight: 1, ...extra }));
const pure = { ...KPI_DEFAULT, ratingWeight: 0 }; // đúng khung: chất lượng chỉ theo số lần làm lại
const one = { ...pure, minResolved: 1 };

test("sumW cộng trọng số & làm tròn", () => {
  assert.equal(sumW([]), 0);
  assert.equal(sumW([{ weight: 2.5 }, { weight: 0.25 }, {}]), 2.75); // không có hệ số = 0
});

test("rỗng → 0 điểm, chưa đủ ĐK", () => {
  const s = staffScore([]);
  assert.equal(s.perfScore, 0); assert.equal(s.eligible, false); assert.equal(s.breakdown, null);
});

test("ví dụ trong tài liệu: 26 điểm chung + 92,44% × 70 ≈ 90,7", () => {
  // số lượng 100%, tiến độ 100%, chất lượng 77,3% (1436,6 / 1858,2) → TB 92,4%
  const grp = [{ status: "completed", weight: 1436.6, rework: 0 }, { status: "completed", weight: 421.6, rework: 4 }];
  const s = frameworkScore(grp, pure, { total: 26, from: "center" });
  assert.equal(s.breakdown.qty, 100); assert.equal(s.breakdown.progress, 100);
  assert.equal(s.breakdown.quality, 77.3);
  assert.equal(s.perfScore, 91);
});

test("tiến độ: mỗi ngày chậm trừ 25%; chất lượng: mỗi lần làm lại trừ 25%; việc quá hạn làm giảm số lượng", () => {
  const s = frameworkScore([{ status: "completed_late", weight: 4, lateDays: 2 }], one, null);
  assert.equal(s.breakdown.qty, 100); assert.equal(s.breakdown.progress, 50); assert.equal(s.breakdown.quality, 100);
  const r = frameworkScore([{ status: "completed", weight: 4, rework: 1 }], one, null);
  assert.equal(r.breakdown.quality, 75);
  const over = frameworkScore([{ status: "completed", weight: 1 }, { status: "overdue", weight: 1 }], one, null);
  assert.equal(over.breakdown.qty, 50);
});

test("chậm quá 4 ngày không âm điểm (kẹp 0)", () => {
  const s = frameworkScore([{ status: "completed_late", weight: 1, lateDays: 9 }], one, null);
  assert.equal(s.breakdown.progress, 0);
});

test("chưa có điểm tiêu chí chung → tạm tính thang 100; có điểm chung → cộng + 70%", () => {
  const items = mk(10, "completed");
  const t = staffScore(items, pure, null);
  assert.equal(t.perfScore, 100); assert.equal(t.breakdown.provisional, true);
  const f = staffScore(items, pure, { total: 24, from: "dept" });
  assert.equal(f.perfScore, 94); assert.equal(f.breakdown.provisional, false);
});

test("đủ điều kiện xếp hạng khi việc quy đổi ≥ minResolved", () => {
  assert.equal(staffScore(mk(4, "completed")).eligible, false);
  assert.equal(staffScore(mk(5, "completed")).eligible, true);
});

test("điểm điều hành dùng cùng công thức, kèm khối lượng/người", () => {
  const m = managerScore([...mk(8, "completed"), ...mk(2, "overdue")], 2, { totalReq: 4, slowCount: 1 }, pure, { total: 28, from: "center" });
  assert.equal(m.resolvedW, 10); assert.equal(m.perHead, 5); assert.equal(m.onTimeRate, 80);
  assert.equal(m.breakdown.reqCount, 4);
  assert.equal(m.perfScore, Math.round(28 + 80 * 0.7));
});

test("tiêu chí chung: 3 phần × 10, lượt cao nhất đã có là chính thức", () => {
  assert.equal(roundTotal({ a: 10, b: 9, c: 6 }), 25);
  assert.equal(roundTotal({ a: 15, b: 0, c: 0 }), 10);
  assert.equal(roundTotal({}), null);
  assert.deepEqual(commonFinal({ self: { a: 10, b: 10, c: 10 }, dept: { a: 8, b: 8, c: 8 } }), { total: 24, from: "dept" });
  assert.deepEqual(commonFinal({ self: { a: 9, b: 9, c: 9 }, dept: { a: 8, b: 8, c: 8 }, center: { a: 7, b: 7, c: 7 } }), { total: 21, from: "center" });
  assert.equal(commonFinal({}), null);
});

test("hệ số quy đổi: giờ × độ khó TB ÷ 5 (khớp ví dụ tài liệu)", () => {
  const d = difficultyCoef(96, [3.2, 2, 3.5, 3.5, 2.5]);
  assert.equal(d.avg, 2.94); assert.equal(d.points, 282.24); assert.equal(d.coef, 56.4);
  assert.equal(difficultyCoef(30, [3, 3, 3, 3, 3]).coef, 18);
  assert.equal(difficultyCoef(0, [3, 3, 3, 3, 3]), null);
  assert.equal(difficultyCoef(10, [3, 3, 3, 3, 9]), null);
});

test("xếp loại 90/70/50", () => {
  const m = { excellent: 90, good: 70, pass: 50 };
  assert.deepEqual([90, 89.9, 70, 69, 50, 49].map(s => gradeFor(s, m)), ["excellent", "good", "good", "pass", "pass", "fail"]);
});

test("trọng số mức nghiệm thu: Xuất sắc 100% · Tốt 75% · TB 50% · Kém 0%; chưa chấm = Tốt", () => {
  const cfg = { ...KPI_DEFAULT, ratingWeight: 0.3, minResolved: 1 };
  const q = rating => frameworkScore([{ status: "completed", weight: 1, rating }], cfg, null).breakdown.quality;
  assert.equal(q("xuat_sac"), 100); assert.equal(q("tot"), 92.5); assert.equal(q("tb"), 85); assert.equal(q("kem"), 70);
  assert.equal(q(""), 92.5);
  // kết hợp với làm lại: (0,7 × 75%) + (0,3 × 100%) = 82,5%
  assert.equal(frameworkScore([{ status: "completed", weight: 1, rating: "xuat_sac", rework: 1 }], cfg, null).breakdown.quality, 82.5);
});

test("việc chờ duyệt / chưa đến hạn không làm giảm điểm và không tính vào điều kiện đủ số việc", () => {
  const base = staffScore(mk(5, "completed"));
  for (const st of ["pending_approval", "on_time", "nearly_due"]) {
    const s = staffScore([...mk(5, "completed"), ...mk(5, st)]);
    assert.equal(s.perfScore, base.perfScore); assert.equal(s.resolved, base.resolved);
    assert.equal(staffScore([...mk(4, "completed"), ...mk(5, st)]).eligible, false);
  }
  assert.equal(staffScore(mk(5, "pending_approval")).perfScore, 0);
});
test("lượt chấm dở không ghi đè lượt cấp dưới đã đủ", () => {
  const dept = { a: 9, b: 9, c: 9 };
  assert.deepEqual(commonFinal({ dept, center: { items: { "I.1": 1 }, a: 1, b: null, c: null } }), { total: 27, from: "dept" });
  assert.equal(commonFinal({ self: { a: 9 } }), null);
  const items = Object.fromEntries(COMMON_SECTIONS.flatMap(s => s.items.map(i => [i.id, 0])));
  assert.deepEqual(commonFinal({ dept, center: { items } }), { total: 0, from: "center" }); // chấm đủ, toàn 0 điểm vẫn là chính thức
});
test("đã gia hạn: xong trong hạn mới thì không bị tính trễ dù từng khai nguyên nhân trễ", () => {
  const t = { completed: true, deadline: "2026-12-20", late_reason: "khac", requested_at: "09:00 18/12/2026", completed_at: "2026-12-19T02:00:00Z" };
  assert.equal(getStatus(t), "completed");
  assert.equal(getStatus({ ...t, deadline: "2026-12-10" }), "completed_late");
  assert.equal(getStatus({ completed: true, deadline: "2026-12-20", late_reason: "khac" }), "completed_late"); // không có mốc ngày
});
