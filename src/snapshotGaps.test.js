import test from "node:test";
import assert from "node:assert/strict";
import { snapshotGaps } from "./snapshotGaps.js";

const full = JSON.stringify({ a: 9, b: 9, c: 9 });
const row = (eid, eligible = true) => ({ eid, name: eid, eligible });
const kc = (eid, o) => ({ eid, year: 2026, month: 12, ...o });
test("đủ điểm Trung tâm, không còn việc chờ duyệt → sẵn sàng; người chưa đủ điều kiện không chặn", () => {
  assert.equal(snapshotGaps([row("a"), row("b", false)], [kc("a", { center: full })], [], 2026, 12).ready, true);
});
test("thiếu điểm chung, Trung tâm chưa chấm, còn việc chờ duyệt → chưa sẵn sàng", () => {
  const tasks = [{ status: "pending_approval", deadline: "2026-12-30", weight: 2 }, { status: "completed", deadline: "2026-12-03", weight: 0 }, { status: "pending_approval", deadline: "2027-01-02" }];
  const g = snapshotGaps([row("a"), row("b")], [kc("b", { dept: full, center: JSON.stringify({ items: { "I.1": 1 } }) })], tasks, 2026, 12);
  assert.deepEqual(g, { noCommon: ["a"], notCenter: ["b"], pending: 1, noProduct: 1, ready: false });
});
