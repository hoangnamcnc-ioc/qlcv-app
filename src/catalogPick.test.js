import test from "node:test";
import assert from "node:assert/strict";
import { catalogOptions } from "./catalogPick.js";
const items = [...Array.from({ length: 160 }, (_, i) => ({ code: `CH.BC.${String(i).padStart(3, "0")}`, name: "Báo cáo " + i })), { code: "CH.SK.001", name: "Sáng kiến được công nhận" },
  { code: "HT-NTS-001", name: "Xử lý sự cố đường truyền", dept: "HT-NTS" }, { code: "HCTH-001", name: "Đấu thầu", dept: "HCTH" }, { code: "HT-NTS-002", name: "Đã ngừng", dept: "HT-NTS", active: false }];
const codes = g => g.flatMap(x => x.items.map(i => i.code));
test("không cắt bớt danh mục; mã riêng của phòng đứng đầu; không lẫn mã phòng khác hay mã ngừng dùng", () => {
  const g = catalogOptions(items, "HT-NTS", "");
  assert.equal(codes(g).length, 162); assert.equal(codes(g)[0], "HT-NTS-001");
  assert.ok(!codes(g).includes("HCTH-001") && !codes(g).includes("HT-NTS-002"));
  assert.equal(codes(catalogOptions(items, undefined, "")).length, 161);
});
test("tìm không dấu, nhiều từ không cần liền nhau", () => {
  assert.deepEqual(codes(catalogOptions(items, "HT-NTS", "su co truyen")), ["HT-NTS-001"]);
  assert.deepEqual(codes(catalogOptions(items, "HT-NTS", "Sáng nhận")), ["CH.SK.001"]);
  assert.deepEqual(catalogOptions(items, "HT-NTS", "không có gì"), []);
});
test("mã hỗ trợ dùng chung nằm trong nhóm riêng và tìm được theo từ thường dùng", () => {
  const g = catalogOptions([...items, { code: "CH.HT.001", name: "Hỗ trợ người dùng nhanh qua điện thoại, Zalo" }], "HT-NTS", "ho tro nguoi dung");
  assert.deepEqual([g.length, g[0].label, codes(g)[0]], [1, "Dùng chung · Hỗ trợ người dùng, sự cố", "CH.HT.001"]);
});
