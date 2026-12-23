import { useState } from "react";
import { supabase } from "../supabase";
import { askConfirm } from "../dialog";

const ROLE_RANK = { "Trưởng phòng": 0, "TP. HCTH": 0, "Phó trưởng phòng": 1, "Phó phòng": 1, "PT Kế toán": 1.5, "Chuyên viên": 2, "Nhân viên": 3, "Văn thư": 4, "Bảo vệ": 5 };

// CRUD nhân viên + form thêm/sửa + sắp xếp danh sách theo phòng ban.
export default function useEmployees({ employees, setEmployees, showToast, setSaving, onCreated, isUsernameTaken }) {
  // Kiểm tra lỗi ghi (RLS/mạng…) và BÁO người dùng — tránh "đã lưu" giả khi CSDL từ chối. Trả boolean thành/bại.
  const addEmployee = async d => { setSaving(true); const e = { ...d, id: `e${Date.now()}` }; const { error } = await supabase.from("employees").insert(e); if (error) { showToast("Lỗi: " + (error.message || "không thêm được nhân viên"), "error"); setSaving(false); return false; } setEmployees(p => [...p, e]); showToast("Đã thêm"); setSaving(false); return e; };
  const updateEmployee = async (id, d) => { setSaving(true); const { error } = await supabase.from("employees").update(d).eq("id", id); if (error) { showToast("Lỗi: " + (error.message || "không lưu được"), "error"); setSaving(false); return false; } setEmployees(p => p.map(e => e.id === id ? { ...e, ...d } : e)); setSaving(false); return true; };
  const deleteEmployee = async id => { setSaving(true); const { error } = await supabase.from("employees").delete().eq("id", id); if (error) { showToast("Lỗi: " + (error.message || "không xóa được"), "error"); setSaving(false); return false; } setEmployees(p => p.filter(e => e.id !== id)); setSaving(false); return true; };

  const [empForm, setEmpForm] = useState(null);
  const [empDeptTab, setEmpDeptTab] = useState("HCTH");
  const openCreateEmp = dept => setEmpForm({ data: { name: "", dept: dept || "HCTH", role: "Nhân viên", no_kpi: false }, editId: null, createAccount: true });
  const openEditEmp = emp => setEmpForm({ data: { name: emp.name, dept: emp.dept, role: emp.role, no_kpi: !!emp.no_kpi }, editId: emp.id });
  const submitEmp = async () => { const { data, editId, createAccount, username } = empForm; const nm = (data.name || "").trim(); if (!nm) return;
    // Chặn TRÙNG tên cùng phòng (cảnh báo, cho phép xác nhận nếu thực sự trùng tên).
    const dup = (employees || []).some(e => e.id !== editId && e.dept === data.dept && (e.name || "").trim().toLowerCase() === nm.toLowerCase());
    if (dup && !await askConfirm(`Phòng ${data.dept} đã có người tên "${nm}". Vẫn thêm?`)) return;
    // Kiểm tra tên đăng nhập tự sửa TRƯỚC khi lưu nhân viên, tránh có nhân viên mà không có tài khoản.
    if (!editId && createAccount && username && isUsernameTaken?.(username)) { showToast(`Tên đăng nhập "${username}" đã tồn tại — hãy chọn tên khác`, "error"); return; }
    const ok = editId ? await updateEmployee(editId, data) : await addEmployee(data); if (ok === false) return; setEmpForm(null);
    if (!editId && createAccount && onCreated) await onCreated(ok, username); };

  // includeLeft=true: kèm người ĐÃ NGHỈ VIỆC (xem hồ sơ/lịch sử). Mặc định chỉ người đang làm → các danh sách chọn/giao việc không còn thấy họ.
  const deptEmps = (dept, includeLeft = false) => (employees || []).filter(e => e.dept === dept && (includeLeft || !e.left_at)).sort((a, b) => { const ra = ROLE_RANK[a.role] ?? 2, rb = ROLE_RANK[b.role] ?? 2; if (ra !== rb) return ra - rb; const fa = (a.name || "").trim().split(" ").pop(); const fb = (b.name || "").trim().split(" ").pop(); const c = fa.localeCompare(fb, "vi"); return c !== 0 ? c : (a.name || "").localeCompare(b.name || "", "vi"); });

  return {
    addEmployee, updateEmployee, deleteEmployee,
    empForm, setEmpForm, empDeptTab, setEmpDeptTab, openCreateEmp, openEditEmp, submitEmp,
    deptEmps,
  };
}
