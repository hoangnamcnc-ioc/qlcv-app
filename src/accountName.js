// Sinh tên đăng nhập & vai trò hệ thống cho tài khoản tạo kèm nhân viên.
const plain = s => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9\s]/g, "");

// "Nguyễn Vinh Quang" → "quangnv"; trùng thì thêm số: quangnv2, quangnv3…
export const makeUsername = (fullName, taken = []) => {
  const parts = plain(fullName).split(/\s+/).filter(Boolean);
  const ten = parts.pop() || "nhanvien";
  const base = ten + parts.map(p => p[0]).join("");
  const used = new Set(taken.map(u => (u || "").toLowerCase()));
  let name = base;
  for (let i = 2; used.has(name); i++) name = base + i;
  return name;
};

// Chức vụ nhân viên → vai trò tài khoản. Không bao giờ tự cấp quyền "admin".
export const accountRoleFor = (empRole, dept) => {
  if (empRole === "Giám đốc" || empRole === "Phó Giám đốc") return "director";
  if (empRole === "Trưởng phòng") return dept === "HCTH" ? "manager_hcth" : "manager";
  if (empRole === "Phó trưởng phòng") return "deputy_manager";
  return "staff";
};
