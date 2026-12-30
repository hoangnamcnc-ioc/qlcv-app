import test from "node:test";
import assert from "node:assert/strict";
import { catalogOptions, supportCatalog } from "./catalogPick.js";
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
test("phiếu hỗ trợ chỉ còn mã hỗ trợ; phiếu Trung tâm dữ liệu chỉ còn mã sự cố", () => {
  const ht = [1, 2, 3, 4, 5, 6, 7].map(n => ({ code: `CH.HT.00${n}`, name: "x" })), all = [...items, ...ht, { code: "HT-NTS-019", name: "Email", dept: "HT-NTS" }];
  assert.deepEqual(supportCatalog(all, "support").filter(i => i.active !== false).map(i => i.code), ["CH.HT.001", "CH.HT.002", "CH.HT.003", "CH.HT.004", "CH.HT.007", "HT-NTS-019"]);
  assert.deepEqual(supportCatalog(all, "datacenter").map(i => i.code), ["CH.HT.005", "CH.HT.006", "CH.HT.007"]);
  assert.equal(supportCatalog(items, "support").length, items.length);
});
