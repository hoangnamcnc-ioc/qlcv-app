import test from "node:test";
import assert from "node:assert/strict";
import { stepStatus, deadlineAfterReject, rejectedStep, isOwnStepLocked, hasScoredStep, hasOverdueStep } from "./stepTasks.js";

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
const at = (d, h = 16) => new Date(2026, 11, d, h); // 12/2026: 21 = thứ Hai, 25 = thứ Sáu
test("trả lại: cộng bù ngày chờ duyệt, còn ít nhất tới ngày làm việc kế tiếp nếu đã gửi đúng hạn", () => {
  assert.equal(deadlineAfterReject("2026-12-30", at(22), at(22)), "2026-12-30"); // trả ngay trong ngày, hạn còn xa
  assert.equal(deadlineAfterReject("2026-12-22", at(22), at(22)), "2026-12-23"); // gửi đúng ngày hạn, trả cùng ngày
  assert.equal(deadlineAfterReject("2026-12-21", at(21), at(23)), "2026-12-24"); // duyệt chậm 2 ngày
  assert.equal(deadlineAfterReject("2026-12-28", at(21), at(23)), "2026-12-30"); // còn 7 ngày khi gửi → trả lại vẫn còn 7 ngày
  assert.equal(deadlineAfterReject("2026-12-25", at(25), at(25)), "2026-12-28"); // thứ Sáu → thứ Hai
  assert.equal(deadlineAfterReject("2026-12-25", at(25), at(25), ["2026-12-28"]), "2026-12-29"); // thứ Hai nghỉ lễ
});
test("trả lại: gửi trễ thì phần trễ ban đầu vẫn giữ nguyên", () => {
  assert.equal(deadlineAfterReject("2026-12-20", at(22), at(22)), "2026-12-20");
  assert.equal(deadlineAfterReject("2026-12-20", at(22), at(24)), "2026-12-22"); // vẫn trễ 2 ngày tính tới lúc trả
  assert.equal(deadlineAfterReject("2026-12-20", null, at(24)), "2026-12-20");
  assert.equal(deadlineAfterReject("", at(22), at(24)), "");
});
test("gửi đúng hạn, bị trả sau hạn, gửi lại hôm sau → không tính trễ nhưng có 1 lần làm lại", () => {
  const s = rejectedStep({ status: "pending_approval", deadline: "2026-12-21", requested_at: "21/12/2026" }, "deadline", { reason: "Thiếu số liệu", by: "A", now: at(23) });
  assert.deepEqual([s.status, s.rework_count, s.deadline, s.reject_note], ["doing", 1, "2026-12-24", "Thiếu số liệu"]);
  assert.equal(stepStatus([{ ...s, status: "done", requested_at: "24/12/2026" }], 0, s.deadline, at(24)), "completed");
});
test("khóa hạn bước của chính mình; bước đã vào điểm thì không xóa được", () => {
  const s = { lead_eid: "e1", end: "2026-12-20", status: "doing" };
  assert.equal(isOwnStepLocked(s, "end", "e1", false), true);
  assert.equal(isOwnStepLocked(s, "end", "e1", true), false);
  assert.equal(isOwnStepLocked(s, "end", "e2", false), false);
  assert.equal(isOwnStepLocked({ lead_eid: "e1", end: "" }, "end", "e1", false), false); // chưa có hạn: đặt lần đầu được
  assert.equal(hasOverdueStep([s], "end", today), true);
  assert.equal(hasOverdueStep([{ ...s, status: "done" }], "end", today), false);
  assert.equal(hasScoredStep([s], "end", today), true);
  assert.equal(hasScoredStep([{ ...s, end: "2026-12-30" }], "end", today), false);
});
