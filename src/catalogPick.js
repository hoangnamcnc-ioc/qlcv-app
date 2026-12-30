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
// Phiếu hỗ trợ chỉ chọn mã hỗ trợ (nhóm CH.HT) và các mã riêng của phòng đúng nghĩa hỗ trợ người dùng (ký số, email, SSO, gửi nhận văn bản, thư công vụ).
// Mã CH.HT đơn vị thêm sau này hiện ở cả hai loại phiếu. Danh mục chưa có mã CH.HT nào thì để nguyên, tránh form không chọn được gì.
const SUPPORT_OWN = new Set(["HT-NTS-002", "HT-NTS-019", "QL-KTDL-006", "QL-KTDL-011", "QL-KTDL-016"]);
const SUPPORT_ONLY = new Set(["CH.HT.001", "CH.HT.002", "CH.HT.003", "CH.HT.004"]), DATACENTER_ONLY = new Set(["CH.HT.005", "CH.HT.006"]);
export function supportCatalog(items, category) {
  const all = items || [];
  if (!all.some(i => i.active !== false && /^CH\.HT\./.test(i.code))) return all;
  return all.filter(i => category === "datacenter" ? /^CH\.HT\./.test(i.code) && !SUPPORT_ONLY.has(i.code) : SUPPORT_OWN.has(i.code) || (/^CH\.HT\./.test(i.code) && !DATACENTER_ONLY.has(i.code)));
}
