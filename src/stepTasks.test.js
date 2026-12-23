import test from "node:test";
import assert from "node:assert/strict";
import { stepStatus } from "./stepTasks.js";

const today = new Date(2026, 11, 23), D = "2026-12-20";
test("bước quá hạn chưa xong → overdue; chưa tới hạn/đúng ngày hạn/không hạn → chưa tính", () => {
  assert.equal(stepStatus([{ status: "doing" }], 0, D, today), "overdue");
  assert.equal(stepStatus([{ status: "doing" }], 0, "2026-12-23", today), null);
  assert.equal(stepStatus([{ status: "pending" }], 0, "", today), null);
});
test("bước chờ duyệt, bỏ qua, hoặc nhiệm vụ đã kết thúc → không tính", () => {
  for (const status of ["pending_approval", "skipped"]) assert.equal(stepStatus([{ status }], 0, D, today), null);
  assert.equal(stepStatus([{ status: "doing" }], 0, D, today, true), null);
});
test("chỉ bước đang tới lượt bị tính quá hạn", () => {
  const steps = [{ status: "done" }, { status: "doing" }, { status: "pending" }];
  assert.equal(stepStatus(steps, 1, D, today), "overdue");
  assert.equal(stepStatus(steps, 2, D, today), null);
});
test("xong đúng hạn nhưng duyệt chậm → vẫn đúng hạn; yêu cầu sau hạn → trễ", () => {
  assert.equal(stepStatus([{ status: "done", requested_at: "20/12/2026", approved_at: "23/12/2026" }], 0, D, today), "completed");
  assert.equal(stepStatus([{ status: "done", requested_at: "21/12/2026", quality_at: "21/12/2026" }], 0, D, today), "completed_late");
  assert.equal(stepStatus([{ status: "done", approved_at: "22/12/2026" }], 0, D, today), "completed_late");
});
