// Danh sách SẢN PHẨM KPI để chọn trong form — hàm thuần, có test. Không cắt bớt: phải đủ mã riêng của phòng và mã dùng chung.
export const plain = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase();
const COMMON_GROUPS = { LD: "Lãnh đạo, điều hành", VT: "Văn thư, lưu trữ", CV: "Công văn, tờ trình, quyết định", BC: "Báo cáo, tổng hợp", KH: "Kế hoạch, đề án", HN: "Hội nghị, họp, tập huấn", TC: "Tài chính, tài sản", DU: "Công tác Đảng", DT: "Đoàn, công đoàn, phong trào", SK: "Sáng kiến", DX: "Đột xuất", HT: "Hỗ trợ người dùng, sự cố" };
export const commonGroup = code => COMMON_GROUPS[/^CH\.([A-Z]+)\./.exec(code || "")?.[1]] || "Khác";
// Tìm không cần dấu, mọi từ đều phải khớp. Mã riêng của phòng đứng trước, rồi tới mã dùng chung chia theo nhóm.
export function catalogOptions(items, dept, q, deptName = dept) {
  const words = plain(q).split(/\s+/).filter(Boolean), own = [], common = new Map();
  for (const i of items || []) {
    if (i.active === false || (i.dept && i.dept !== dept)) continue;
    if (words.length) { const text = plain(`${i.code} ${i.name} ${i.output || ""}`); if (!words.every(w => text.includes(w))) continue; }
    if (i.dept) own.push(i); else { const g = commonGroup(i.code); common.set(g, [...(common.get(g) || []), i]); }
  }
  return [...(own.length ? [{ label: `Mã riêng của ${deptName}`, items: own }] : []), ...[...common].map(([g, list]) => ({ label: `Dùng chung · ${g}`, items: list }))];
}
