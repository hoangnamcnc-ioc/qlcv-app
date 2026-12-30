import test from "node:test";
import assert from "node:assert/strict";
import { estCoef, kpiProblem, stampKpi, canSettle, taskPreview, reshare, mainPct, collabPct, shareProblem, ownPart, kpiChanged, defaultShare } from "./taskKpi.js";
import { catalogMap, withCoef } from "./catalogCoef.js";
import { hoursSummary, taskHours } from "./workHours.js";

const map = catalogMap([{ code: "A", coef: 3, hours: 6 }, { code: "B", coef: 5 }]);
const nv = { id: "nv", dept: "X", role: "Nhân viên" }, tp = { id: "tp", dept: "X", role: "Trưởng phòng" };
const uTP = { role: "manager", employee_id: "tp", full_name: "TP" }, uGD = { role: "director", full_name: "GD" }, uNV = { role: "staff", employee_id: "nv", full_name: "NV" }, uNV2 = { role: "staff", employee_id: "x", full_name: "NV2" };
const est = (h, q = 1) => ({ est_hours: h, est_difficulty: 2.5, qty: q, kpi_reason: "Sở yêu cầu gấp, đầu ra bảng tổng hợp" });

test("hệ số = giờ × độ khó ÷ 5, nhân số lượng; việc cũ không có số lượng giữ nguyên", () => {
  assert.equal(estCoef(4, 2.5), 2); assert.equal(estCoef(0.5, 2), 0.2); assert.equal(estCoef(null, 2), 0);
  assert.equal(withCoef({ catalog_code: "A" }, map).weight, 3);
  assert.equal(withCoef({ catalog_code: "A", qty: 30 }, map).weight, 90);
  assert.equal(withCoef({ ...est(4, 2) }, map).weight, 0); // chưa chốt
  assert.equal(withCoef({ ...est(4, 2), kpi_set_by: "TP" }, map).weight, 4);
  assert.equal(withCoef({ ...est(4), kpi_set_by: "TP", catalog_code: "A" }, map).weight, 3); // có mã thì theo mã
});
test("ai được chốt giờ: cấp trên đến 16 giờ, trên đó Ban Giám đốc, không tự chốt", () => {
  assert.equal(canSettle(uTP, nv, est(16)), true); assert.equal(canSettle(uTP, nv, est(4, 5)), false);
  assert.equal(canSettle(uGD, nv, est(40)), true); assert.equal(canSettle(uTP, tp, est(1)), false);
  assert.equal(canSettle(uNV, nv, est(1)), false); assert.equal(canSettle(uNV2, nv, est(1)), false);
  assert.equal(stampKpi(est(4), uTP, nv, "n").kpi_set_by, "TP"); assert.equal(stampKpi({ ...est(4), kpi_set_by: "giả" }, uNV, nv, "n").kpi_set_by, null);
  assert.deepEqual([stampKpi({ ...est(4), catalog_code: "A" }, uTP, nv, "n").est_hours, stampKpi({ catalog_code: "A", qty: "" }, uTP, nv, "n").qty], [null, 1]);
});
test("kiểm tra form", () => {
  assert.equal(kpiProblem({ catalog_code: "A", qty: 2 }), ""); assert.equal(kpiProblem(est(4)), "");
  assert.match(kpiProblem({ catalog_code: "A", qty: 0 }), /Số lượng/); assert.match(kpiProblem({ catalog_code: "A", qty: 1.5 }), /Số lượng/);
  assert.match(kpiProblem({}), /Chọn sản phẩm/); assert.match(kpiProblem({ ...est(4), kpi_reason: "gấp" }), /lý do/);
  assert.deepEqual(taskPreview({ catalog_code: "B", qty: 2 }, map.get("B")), { qty: 2, unitHours: 10, unitCoef: 5, hours: 20, coef: 10, estimated: true });
  assert.equal(kpiChanged({ catalog_code: "A" }, { catalog_code: "A", qty: 1, est_hours: null }), false);
});
test("chia phần trăm phối hợp: cả nhóm 100%, việc cũ giữ cách ½", () => {
  const old = { eid: "a", collab_eids: '["b"]', weight: 10 };
  assert.deepEqual([collabPct(old, "b"), mainPct(old), ownPart(old).weight], [50, 100, 10]);
  assert.equal(reshare(old, ["b", "c"]), null);
  let t = { eid: "a", collab_eids: "[]", weight: 10 };
  t = { ...t, collab_shares: reshare(t, ["b"]), collab_eids: '["b"]' }; assert.deepEqual([collabPct(t, "b"), mainPct(t)], [40, 60]);
  t = { ...t, collab_shares: reshare(t, ["b", "c"]), collab_eids: '["b","c"]' }; assert.deepEqual([collabPct(t, "b"), collabPct(t, "c"), mainPct(t)], [20, 20, 60]);
  assert.equal(ownPart(t).weight, 6); assert.equal(shareProblem(t), "");
  assert.match(shareProblem({ ...t, collab_shares: '{"b":50,"c":45}' }), /10%/); assert.match(shareProblem({ ...t, collab_shares: '{"b":50,"c":null}' }), /từng người/);
  const keep = JSON.parse(reshare({ ...t, collab_shares: '{"b":70,"c":15}' }, ["b", "c", "d"])); assert.deepEqual(keep, { b: 70, c: 15, d: 5 });
  for (let n = 1; n <= 40; n++) assert.ok(defaultShare(n) * n <= 40 || n > 40, "n=" + n);
});
test("giờ công theo số lượng, phần của từng người, tỷ lệ đột xuất", () => {
  assert.equal(taskHours({ catalog_code: "A", qty: 2, share: 0.5 }, map).hours, 6);
  assert.deepEqual(taskHours({ ...est(8), kpi_set_by: "TP" }, map), { hours: 8, estimated: false });
  const r = hoursSummary([{ catalog_code: "A", qty: 2 }, { ...est(4), kpi_set_by: "TP", adhoc: true, weight: 2 }], map, 1888, 0);
  assert.deepEqual([r.hours, r.adhocPct], [16, 25]);
});
