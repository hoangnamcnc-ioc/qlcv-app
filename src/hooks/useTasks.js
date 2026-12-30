import { stampKpi, pickKpi, kpiText, kpiChanged, hasEst, reshare } from "../taskKpi";
import { useState, useMemo } from "react";
import { supabase } from "../supabase";
import { isDailyRecurring } from "../taskNudge";
import { DEPTS, RATING, LATE_REASONS, STATUS_ORDER } from "../constants";
import { todayStr, nowStr, fmtDate, parseNowStr, getStatus, isCompletedStatus, isLateStatus, parseJSON } from "../helpers";
import { askConfirm, askPrompt } from "../dialog";
import { canJudge, isRoutedApprover, canDeleteTaskOf } from "../approvalRules";
import { deadlineAfterReject } from "../stepTasks";
import { writeTolerant } from "../dbTolerant";
import { w } from "../scoring";

const same = t => t;

const PAGE_SIZE = 20;

// Toàn bộ logic nghiệp vụ của "Nhiệm vụ": phân quyền, CRUD, luồng yêu cầu/duyệt hoàn thành,
// lọc/phân trang, và các danh sách phái sinh dùng cho thông báo.
// Tách khỏi App.jsx để component chính không phải ôm hết state + xử lý của module này.
export default function useTasks({ tasks, setTasks, employees, currentUser, canSeeAll, userDept, canCreate, showToast, getEmp, setModal, setSaving, delegations, users, decorate = same, holidays = [] }) {
  // ── Phân quyền ──
  // Nhân viên NAY được XEM toàn bộ việc của phòng mình (chỉ xem — sửa/cập nhật/duyệt vẫn giới hạn theo quyền
  // riêng ở canEditTask/canUpdateProgress/canApprove). Cộng tác viên khác phòng vẫn thấy việc mình phối hợp.
  // Phạm vi hiện trong DANH SÁCH Nhiệm vụ (không ảnh hưởng Báo cáo — báo cáo dùng computedGlobal, đã tải đủ):
  //  • admin/BGĐ (canSeeAll): thấy mọi việc.
  //  • Quản lý phòng (canCreate): thấy mọi việc PHÒNG mình.
  //  • NHÂN VIÊN thường: CHỈ thấy việc của CHÍNH MÌNH + việc PHỐI HỢP (không thấy việc người khác).
  const canSeeTask = useMemo(() => (t) => {
    if (!currentUser) return false;
    if (canSeeAll) return true;
    const myEid = currentUser.employee_id;
    if (t.eid === myEid) return true;
    if (parseJSON(t.collab_eids, []).includes(myEid)) return true;
    if (canCreate && userDept && t.dept === userDept) return true; // trưởng/phó phòng: cả phòng
    return false;
  }, [currentUser, canSeeAll, canCreate, userDept]);
  const canEditTask = useMemo(() => (t) => { if (!currentUser) return false; if (["admin", "director"].includes(currentUser.role)) return true; if (["manager", "deputy_manager", "manager_hcth"].includes(currentUser.role)) return t.dept === userDept; return false; }, [currentUser, userDept]);
  const canDeleteTask = useMemo(() => t => canDeleteTaskOf(currentUser, userDept, t, todayStr), [currentUser, userDept]); // việc đã vào điểm KPI: chỉ BGĐ xóa
  // Cập nhật tiến độ: người chủ trì, quản lý, VÀ người phối hợp (họ đóng góp phần việc nên được ghi nhận tiến độ).
  const canUpdateProgress = useMemo(() => (t) => canEditTask(t) || currentUser?.employee_id === t.eid || parseJSON(t.collab_eids, []).includes(currentUser?.employee_id), [canEditTask, currentUser]);
  // Yêu cầu hoàn thành: CHỈ người chủ trì (t.eid) + quản lý — KHÔNG tính người phối hợp, vì hoàn thành là
  // chốt kết quả của cả nhiệm vụ, phải do người chịu trách nhiệm chính quyết định (đồng bộ với canProposeExtension).
  const canRequestCompletion = useMemo(() => (t) => canEditTask(t) || currentUser?.employee_id === t.eid, [canEditTask, currentUser]);
  // Không ai tự duyệt/chấm việc của mình; việc của Phó → Trưởng/BGĐ, việc của Trưởng → BGĐ (approvalRules.js).
  const judge = t => canJudge(currentUser, getEmp(t.eid));
  const routedToMe = t => isRoutedApprover({ user: currentUser, userDept, task: t, assignee: getEmp(t.eid), assigner: (users || []).find(u => u.id === t.created_by_id), employees });
  const canRate = (t) => { const st = t.status || getStatus(t); if (st === "completed_late") return false; if (!t.completed && st !== "completed") return false;
    if (!judge(t)) return false;
    if (routedToMe(t)) return true;
    // Việc nhân viên TỰ TẠO: người tạo (nhân viên) KHÔNG được tự chấm điểm mình — chỉ Trưởng/Phó phòng (hoặc BGĐ) chấm.
    if (t.self_created) return isDeptManagerOf(t) || ["admin", "director"].includes(currentUser.role);
    if (t.created_by_id) { if (currentUser.id === t.created_by_id) return true; return isForwarder(t); } return canCreate; };
  // Đúng người đã giao việc (hoặc người đã chuyển tiếp gần nhất) — dùng để quyết định AI ĐƯỢC CHỦ ĐỘNG BÁO,
  // không tính Admin/BGĐ vào đây để tránh mọi BGĐ đều nhận thông báo của tất cả nhiệm vụ trong hệ thống.
  // Người chuyển tiếp nhận theo MÃ tài khoản (SQL 54); dữ liệu cũ chưa có mã thì tạm theo họ tên.
  const isForwarder = t => !!t.forwarded_by && (t.forwarded_by_id ? t.forwarded_by_id === currentUser.id : t.forwarded_by === currentUser.full_name);
  const isGiver = t => !!currentUser && !t.self_created /* việc tự tạo do TP/PP duyệt, không phải người tạo */ && (t.created_by_id === currentUser.id || isForwarder(t));
  const isAssigner = t => isGiver(t) && judge(t);
  // Ủy quyền duyệt: Trưởng phòng vắng mặt có thể ủy quyền cho Phó phòng duyệt thay trong 1 khoảng ngày cụ thể.
  // Chỉ áp dụng theo created_by_id (người giao gốc) — không tính chuyển tiếp (forwarded_by) vì đó lưu dạng tên,
  // không có id để đối chiếu ủy quyền một cách chắc chắn.
  const isDelegatedApprover = (t) => { if (!currentUser || !t.created_by_id || !judge(t)) return false; const now = todayStr; return (delegations || []).some(d => !d.revoked && d.delegate_id === currentUser.id && d.delegator_id === t.created_by_id && d.start_date <= now && d.end_date >= now); };
  // Duyệt hoàn thành: đúng người đã giao việc, hoặc người đang được ủy quyền duyệt thay, mới được duyệt & nhận xét —
  // Admin/BGĐ vẫn giữ quyền duyệt thay (nút bấm) để tránh việc bị kẹt khi người giao việc vắng mặt,
  // nhưng KHÔNG được chủ động báo qua chuông/popup đăng nhập (xem isAssigner ở trên).
  // Riêng nhiệm vụ tự sinh từ mẫu định kỳ (t.template_id): TP/PTP của PHÒNG NGƯỜI THỰC HIỆN luôn duyệt được,
  // bất kể ai đứng tên tạo mẫu — vì đây là việc thường quy của phòng, TP/PTP quản lý người đó phải chốt được.
  const isDeptManagerOf = (t) => !!currentUser && ["manager", "deputy_manager", "manager_hcth"].includes(currentUser.role) && t.dept === userDept;
  const canApprove = (t) => { if (!currentUser) return false; if (["admin", "director"].includes(currentUser.role)) return true; if (isAssigner(t) || routedToMe(t)) return true; if ((t.template_id || t.self_created) && isDeptManagerOf(t) && judge(t)) return true; return isDelegatedApprover(t); };
  const canForward = (t) => { if (!currentUser) return false; if (t.completed || isCompletedStatus(t.status)) return false; return ["manager", "deputy_manager", "manager_hcth"].includes(currentUser.role) && t.dept === userDept; };
  const canSetLateReason = (t) => isLateStatus(t.status) && (currentUser?.employee_id === t.eid || parseJSON(t.collab_eids, []).includes(currentUser?.employee_id) || canCreate);
  // Đề xuất gia hạn deadline: chỉ đúng người được giao chính (không tính người phối hợp) mới đề xuất được,
  // và chỉ khi chưa có đề xuất nào khác đang treo (mỗi lúc chỉ 1 đề xuất chờ xử lý).
  const canProposeExtension = (t) => !!currentUser && currentUser.employee_id === t.eid && !t.completed && !t.completion_requested && !t.ext_proposed;
  // Nhân viên được sửa lại việc mình TỰ TẠO khi CHƯA hoàn thành & chưa gửi duyệt (sửa tiêu đề/mô tả/ưu tiên/đính kèm).
  // Không đổi được người nhận/phòng (khóa = chính mình) và hạn chót (dùng "đề xuất gia hạn" như việc thường).
  const canEditOwnSelfTask = (t) => !!currentUser && currentUser.role === "staff" && t.self_created && t.eid === currentUser.employee_id && !t.completed && !t.completion_requested;

  // ── CRUD ──
  const addTask = async data => { setSaving(true); const selfCreated = !canCreate; const h = [{ action: selfCreated ? "Nhân viên tự tạo việc (chờ Trưởng phòng duyệt)" : "Tạo nhiệm vụ", by: currentUser.full_name, at: nowStr() }]; // Nhập sẵn 100%: chỉ hoàn thành ngay khi người tạo có quyền duyệt người thực hiện; còn lại chuyển sang chờ duyệt.
    const full = data.progress === 100, done = full && !selfCreated && canJudge(currentUser, getEmp(data.eid));
    const t = { ...data, id: `t${Date.now()}`, completed: done, ...(done ? { completed_at: new Date().toISOString() } : full ? { completion_requested: true, requested_by: currentUser.full_name, requested_at: nowStr() } : {}), created: todayStr, created_by_id: currentUser.id, created_by_name: currentUser.full_name, self_created: selfCreated, pending_create: selfCreated, forwarded_by: "", deleted: false, history: JSON.stringify(h), rating: "", rating_note: "", rated_by: "", rated_at: "", late_reason: "", late_note: "" }; const { error } = await supabase.from("tasks").insert(t); if (!error) { setTasks(p => [t, ...p]); showToast(selfCreated ? "Đã gửi — chờ Trưởng phòng duyệt việc bạn tự tạo" : "Đã tạo nhiệm vụ"); } else { console.error("Lỗi tạo nhiệm vụ:", error); showToast("Lỗi: " + (error.message || "không tạo được"), "error"); } setSaving(false); return error ? null : t; };
  // Trưởng/Phó phòng (hoặc BGĐ) duyệt việc nhân viên tự tạo -> việc mới chính thức được ghi nhận (tính vào báo cáo).
  const approveCreateTask = async (id, kpi) => { const task = tasks.find(t => t.id === id); if (!task) return; const h = parseJSON(task.history, []); const st = kpi ? pickKpi(stampKpi(kpi, currentUser, getEmp(task.eid), nowStr())) : {}; const was = kpi && kpiChanged(task, st) ? ` (trước: ${kpiText(task)})` : ""; h.push({ action: "Duyệt việc nhân viên tự tạo" + (kpi ? `, xác nhận KPI: ${kpiText(st)}${was}` : ""), by: currentUser.full_name, at: nowStr() }); const patch = { ...st, pending_create: false, history: JSON.stringify(h) }; const { error } = await supabase.from("tasks").update(patch).eq("id", id); if (!error) { setTasks(p => p.map(t => t.id === id ? { ...t, ...patch } : t)); setModal(null); showToast(hasEst(st) && !st.kpi_set_by ? "Đã duyệt. Giờ và độ khó còn chờ Ban Giám đốc chốt mới tính điểm" : "Đã duyệt — việc được chính thức ghi nhận"); } else showToast("Lỗi: " + (error.message || ""), "error"); };
  // Chốt giờ + độ khó cho việc chưa có mã trong Bảng KPI (hoặc gắn luôn mã có sẵn).
  const settleTaskKpi = async (id, kpi) => {
    const task = tasks.find(t => t.id === id); if (!task) return;
    const st = pickKpi(stampKpi(kpi, currentUser, getEmp(task.eid), nowStr()));
    if (hasEst(st) && !st.kpi_set_by) { showToast("Tổng giờ vượt mức bạn được chốt, cần Ban Giám đốc", "error"); return; }
    if (await updateTask(id, st, `Chốt KPI: ${kpiText(st)}${kpiChanged(task, st) ? ` (trước: ${kpiText(task)})` : ""}`)) setModal(null);
  };
  // Từ chối việc nhân viên tự tạo: BẮT BUỘC nhập lý do (≥5 ký tự). KHÔNG xóa vào thùng rác mà GIỮ LẠI
  // làm BẰNG CHỨNG — đánh dấu create_rejected + lưu lý do/người/thời điểm; loại khỏi mọi danh sách việc
  // đang hoạt động nhưng vẫn tra cứu được ở tab "Việc tự tạo bị từ chối" trong Báo cáo.
  const rejectCreateTask = async (id, reason) => {
    const task = tasks.find(t => t.id === id); if (!task) return false;
    const r = (reason || "").trim();
    if (r.length < 5) { showToast("Bắt buộc nêu rõ lý do từ chối (ít nhất 5 ký tự)", "error"); return false; }
    const h = parseJSON(task.history, []);
    h.push({ action: `Từ chối việc nhân viên tự tạo: "${r}"`, by: currentUser.full_name, at: nowStr() });
    const patch = { pending_create: false, create_rejected: true, create_reject_reason: r, create_rejected_by: currentUser.full_name, create_rejected_at: nowStr(), history: JSON.stringify(h) };
    const { error } = await supabase.from("tasks").update(patch).eq("id", id);
    if (!error) { setTasks(p => p.map(t => t.id === id ? { ...t, ...patch } : t)); setModal(null); showToast("Đã từ chối — lý do đã được ghi lại làm bằng chứng"); return true; }
    showToast("Lỗi: " + (error.message || ""), "error"); return false;
  };
  // LƯU Ý: progress===100 KHÔNG còn tự động suy ra completed:true — hoàn thành chỉ được đặt tường minh
  // qua confirmApproveCompletion (sau khi TP/PP/BGĐ duyệt), tránh việc "Yêu cầu hoàn thành" (cũng set progress:100)
  // vô tình bỏ qua bước duyệt.
  const updateTask = async (id, updates, note, opts = {}) => { const task = tasks.find(t => t.id === id); if (!opts.skipGuard && updates.progress === 100 && task && getStatus(task) === "overdue" && !task.late_reason) { showToast("Nhiệm vụ đã quá hạn. Vui lòng nhập nguyên nhân trễ hạn trước khi hoàn thành.", "error"); setModal(m => (m && m.id === id) ? { ...m, status: "overdue" } : { ...task, status: "overdue" }); return false; } if (!opts.silent) setSaving(true); if (note && task) { const h = parseJSON(task.history, []); h.push({ action: note, by: currentUser.full_name, at: nowStr() }); updates.history = JSON.stringify(h); } if (updates.completed === false) updates.completed_at = null; const { error } = await supabase.from("tasks").update(updates).eq("id", id); if (!error) { setTasks(p => p.map(t => t.id === id ? { ...t, ...updates } : t)); if (!opts.silent) showToast("Đã cập nhật"); } else if (!opts.silent) showToast("Lỗi: " + (error.message || ""), "error"); if (!opts.silent) setSaving(false); return !error; };

  const [forwardModal, setForwardModal] = useState(null);
  const [forwardEid, setForwardEid] = useState("");
  const forwardTask = async () => { if (!forwardModal || !forwardEid) return; const task = forwardModal; const newEmp = getEmp(forwardEid); const oldEmp = getEmp(task.eid);
    const keepOld = !!task.eid && task.eid !== forwardEid && await askConfirm(`${oldEmp?.name || "Người phụ trách cũ"} có tiếp tục PHỐI HỢP việc này không?\n\nNếu có, người này được tính một phần khối lượng khi việc hoàn thành (mặc định 40%, sửa được trong form Sửa việc; việc cũ tính ½). Nếu chỉ bàn giao và không làm tiếp, chọn "Không".`, { okText: "Có, giữ phối hợp", cancelText: "Không" });
    setSaving(true); const h = parseJSON(task.history, []); h.push({ action: `Chuyển tiếp cho ${newEmp?.name || "?"} thực hiện (phụ trách: ${oldEmp?.name || currentUser.full_name})`, by: currentUser.full_name, at: nowStr() });
    const collab = parseJSON(task.collab_eids, []); if (keepOld && !collab.includes(task.eid)) collab.push(task.eid); const newCollab = collab.filter(id => id !== forwardEid);
    const updates = { eid: forwardEid, collab_eids: JSON.stringify(newCollab), ...("collab_shares" in task ? { collab_shares: reshare({ ...task }, newCollab) } : {}), forwarded_by: currentUser.full_name, forwarded_by_id: currentUser.id, history: JSON.stringify(h) };
    const { error } = await writeTolerant(r => supabase.from("tasks").update(r).eq("id", task.id), updates); if (!error) { setTasks(p => p.map(t => t.id === task.id ? { ...t, ...updates } : t)); showToast(`Đã chuyển tiếp cho ${newEmp?.name}`); setForwardModal(null); setForwardEid(""); } else { showToast("Lỗi: " + (error.message || "không chuyển được"), "error"); } setSaving(false); };

  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const deleteTaskFn = async id => { const task = tasks.find(t => t.id === id); if (task && !canDeleteTask(task)) { showToast("Việc đã xong hoặc đã quá hạn thì chỉ Ban Giám đốc được xóa", "error"); return; } setSaving(true); const h = task ? parseJSON(task.history, []) : []; h.push({ action: "Xóa nhiệm vụ", by: currentUser.full_name, at: nowStr() }); const { error } = await supabase.from("tasks").update({ deleted: true, history: JSON.stringify(h) }).eq("id", id); if (error) { showToast("Lỗi: " + (error.message || "không xóa được"), "error"); setSaving(false); return; } setTasks(p => p.map(t => t.id === id ? { ...t, deleted: true } : t)); setModal(null); setSaving(false); showToast("Đã chuyển vào thùng rác"); };
  const restoreTaskFn = async id => { setSaving(true); const { error } = await supabase.from("tasks").update({ deleted: false }).eq("id", id); if (error) { showToast("Chưa khôi phục được: " + (error.message || ""), "error"); setSaving(false); return; } setTasks(p => p.map(t => t.id === id ? { ...t, deleted: false } : t)); setSaving(false); showToast("Đã khôi phục"); };
  const purgeTaskFn = async id => { setSaving(true); const { error } = await supabase.from("tasks").delete().eq("id", id); if (error) { showToast("Chưa xóa được: " + (error.message || ""), "error"); setSaving(false); return; } setTasks(p => p.filter(t => t.id !== id)); setSaving(false); showToast("Đã xóa vĩnh viễn"); };

  // ── Yêu cầu hoàn thành → Chờ duyệt → Duyệt & đánh giá (TP/PP/BGĐ) ──
  const isSuspiciousCompletion = t => { if ((t.progress || 0) >= 80) return false; const dl = new Date(t.deadline); dl.setHours(23, 59, 59, 999); const hoursLeft = (dl - new Date()) / 3600000; return hoursLeft >= 0 && hoursLeft <= 24; };

  const [completionNoteModal, setCompletionNoteModal] = useState(null);
  const [completionNote, setCompletionNote] = useState("");
  const [completionFiles, setCompletionFiles] = useState([]);

  // Trả về true/false báo cho nơi gọi biết hành động có thực hiện được không — quan trọng vì
  // TaskModal đóng modal chi tiết ngay sau khi gọi hàm này; nếu không phân biệt được thành công/bị
  // chặn, modal sẽ tự đóng cả khi bị chặn (VD: quá hạn chưa có lý do trễ), làm mất luôn ô chọn lý do
  // vừa được mở ra để nhân viên điền — nhìn như bấm nút không có tác dụng gì.
  // Bỏ hoàn thành: hỏi rõ là LÀM LẠI (trừ điểm chất lượng) hay chỉ bấm nhầm (không trừ).
  const undoDone = async t => {
    if (!await askConfirm("Bỏ trạng thái hoàn thành của nhiệm vụ này? Đánh giá hiện tại sẽ bị xóa.")) return;
    const redo = "rework_count" in t && await askConfirm("Vì sao bỏ hoàn thành?\n\n• Kết quả chưa đạt, phải làm lại: trừ điểm chất lượng KPI.\n• Bấm nhầm hoặc cần sửa thông tin: không trừ.", { okText: "Phải làm lại (trừ KPI)", cancelText: "Bấm nhầm (không trừ)" });
    await updateTask(t.id, { completed: false, completion_requested: false, ...(redo ? { rework_count: (t.rework_count || 0) + 1 } : {}), progress: t.progress >= 100 ? 90 : t.progress, completed_at: null, rating: "", rating_note: "", rated_by: "", rated_at: "", completion_note: "", suspicious_completion: false }, redo ? "Bỏ hoàn thành — yêu cầu làm lại" : "Bỏ hoàn thành (bấm nhầm/sửa thông tin, không tính làm lại)");
  };
  const toggleDone = t => {
    const st = t.status || getStatus(t);
    if (t.completed) {
      if (!canEditTask(t)) { showToast("Chỉ Trưởng phòng/Phó phòng/Ban Giám đốc mới được bỏ hoàn thành", "error"); return false; }
      undoDone(t);
      return true;
    }
    if (t.completion_requested) { showToast("Nhiệm vụ đang chờ duyệt hoàn thành", "error"); return false; }
    // Phụ thuộc: không cho hoàn thành nếu việc "chờ trước" chưa xong (tránh làm sai thứ tự phối hợp nhiều khâu).
    if (t.depends_on) { const dep = tasks.find(x => x.id === t.depends_on); if (dep && !dep.deleted && !dep.completed) { showToast(`Chưa thể hoàn thành: đang chờ việc "${dep.title}" hoàn thành trước.`, "error"); return false; } }
    // Chốt chặn ở ĐÂY (điểm duy nhất xử lý yêu cầu hoàn thành) — bao cả trường hợp người phối hợp kéo
    // thanh tiến độ lên 100% (cũng gọi vào hàm này), không chỉ nút bấm.
    if (!canRequestCompletion(t)) { showToast("Chỉ người chủ trì hoặc quản lý mới được yêu cầu hoàn thành. Người phối hợp chỉ cập nhật tiến độ phần việc của mình.", "error"); return false; }
    // Race condition đã xảy ra thực tế: nhân viên chọn "Nguyên nhân trễ" rồi bấm "Yêu cầu hoàn thành"
    // ngay sau đó — nếu bấm trước khi setLateReasonFn (async) kịp lưu xong, `t` truyền vào đây vẫn là
    // bản CŨ (chưa có late_reason). Nếu setModal({...t,...}) đè thẳng lên state hiện tại, nó sẽ XOÁ MẤT
    // late_reason vừa lưu thành công ngay sau đó (do setLateReasonFn dùng functional update, có thể tới
    // sau lệnh này) → tạo vòng lặp vô tận "chọn lý do → bấm duyệt → lại bị hỏi lý do → ...". Dùng
    // functional update và ưu tiên giữ state MỚI NHẤT của modal (nếu đang mở đúng nhiệm vụ này) thay vì
    // ghi đè bằng snapshot cũ.
    if (st === "overdue" && !t.late_reason) {
      showToast("Nhiệm vụ đã quá hạn. Vui lòng nhập nguyên nhân trễ hạn trước khi yêu cầu hoàn thành.", "error");
      setModal(m => (m && m.id === t.id) ? { ...m, status: "overdue" } : { ...t, status: "overdue" });
      return false;
    }
    setCompletionNoteModal(t); setCompletionNote(""); setCompletionFiles(parseJSON(t.attachments, []));
    return true;
  };
  const confirmCompletion = async (task) => {
    if (!completionNote || completionNote.trim().length < 20) { showToast("Vui lòng mô tả kết quả (ít nhất 20 ký tự)", "error"); return; }
    const suspicious = isSuspiciousCompletion(task);
    const ok = await updateTask(task.id, { completion_requested: true, requested_by: currentUser.full_name, requested_at: nowStr(), progress: 100, completion_note: completionNote.trim(), suspicious_completion: suspicious, attachments: JSON.stringify(completionFiles) }, `Yêu cầu duyệt hoàn thành: "${completionNote.trim().slice(0, 50)}"`);
    if (!ok) return; // lỗi đã báo, giữ nguyên hộp để gửi lại
    showToast(suspicious ? "⚠️ Yêu cầu hoàn thành đột ngột — trưởng phòng sẽ thấy cảnh báo" : "Đã gửi yêu cầu duyệt hoàn thành", "success");
    setCompletionNoteModal(null); setCompletionNote(""); setCompletionFiles([]);
  };

  const [approveModal, setApproveModal] = useState(null); // task đang chờ duyệt
  const [approveRating, setApproveRating] = useState("");
  const [approveNote, setApproveNote] = useState("");
  const openApproveModal = t => { setApproveModal(t); setApproveRating(""); setApproveNote(""); };
  const confirmApproveCompletion = async () => {
    if (!approveRating) { showToast("Vui lòng chọn mức đánh giá", "error"); return; }
    if (["tb", "kem"].includes(approveRating) && approveNote.trim().length < 10) { showToast("Đánh giá Trung bình/Kém cần ghi rõ nhận xét (ít nhất 10 ký tự) để nhân viên biết cần cải thiện gì", "error"); return; }
    const task = approveModal;
    if (!canApprove(task)) { showToast("Bạn không được tự duyệt việc này — cần cấp trên duyệt", "error"); return; }
    const ok = await updateTask(task.id, { completed: true, completion_requested: false, completed_at: task.completed_at || new Date().toISOString(), rating: approveRating, rating_note: approveNote, rated_by: currentUser.full_name, rated_at: nowStr() }, `Duyệt hoàn thành & đánh giá: ${RATING[approveRating]?.label}`);
    if (!ok) return;
    showToast("Đã duyệt hoàn thành nhiệm vụ");
    setApproveModal(null); setApproveRating(""); setApproveNote("");
  };
  // Trả lại làm tiếp: BẮT BUỘC nêu lý do; tính 1 lần làm lại; cộng bù thời gian chờ duyệt vào hạn chót.
  const rejectCompletionRequest = async (task) => {
    const deadline = deadlineAfterReject(task.deadline, parseNowStr(task.requested_at), new Date(), holidays);
    const moved = deadline !== task.deadline;
    const reason = await askPrompt(`Trả lại "${task.title}" để làm lại?\n\n• Người thực hiện bị trừ điểm chất lượng KPI cho mỗi lần làm lại.\n${moved ? `• Hạn chót chuyển sang ${fmtDate(deadline)} để bù thời gian chờ duyệt.` : "• Hạn chót giữ nguyên."}\n\nLý do trả lại (bắt buộc, ít nhất 5 ký tự):`, "", { okText: "Trả lại" });
    if (reason === null) return;
    if (reason.trim().length < 5) { showToast("Chưa trả lại: cần nêu rõ lý do (ít nhất 5 ký tự)", "error"); return; }
    const ok = await updateTask(task.id, {
      completion_requested: false, progress: Math.min(task.progress || 0, 90),
      ...(moved ? { deadline } : {}),
      ...(task.ext_proposed && task.ext_proposed <= deadline ? { ext_proposed: null, ext_reason: null, ext_requested_by: null, ext_requested_at: null } : {}),
      ...("rework_count" in task ? { rework_count: (task.rework_count || 0) + 1 } : {}),
    }, `Trả lại làm lại: "${reason.trim()}"${moved ? ` (hạn chuyển sang ${fmtDate(deadline)})` : ""}`);
    if (ok) showToast(moved ? `Đã trả lại, hạn mới ${fmtDate(deadline)}` : "Đã trả lại cho người thực hiện");
  };

  // ── Nhắc duyệt: người yêu cầu có thể nhắc nếu treo quá lâu, giới hạn 1 lần/4 giờ để tránh làm phiền ──
  const REMINDER_COOLDOWN_MS = 4 * 3600 * 1000;
  const remindApproval = async (task) => {
    const last = task.reminder_at ? parseNowStr(task.reminder_at) : null;
    if (last && (new Date() - last) < REMINDER_COOLDOWN_MS) { showToast("Bạn vừa nhắc gần đây, vui lòng đợi thêm trước khi nhắc lại", "error"); return; }
    const ok = await updateTask(task.id, { reminder_at: nowStr() }, "Nhắc duyệt hoàn thành", { silent: true });
    if (ok) showToast("Đã nhắc — nhiệm vụ sẽ nổi bật hơn trong thông báo của người duyệt");
    else showToast("Lỗi khi gửi nhắc, vui lòng thử lại", "error");
  };

  // ── Nhắc VIỆC (trưởng phòng/người giao → người thực hiện): tăng bộ đếm số lần nhắc, ghi vào lịch sử để
  // có bằng chứng đã đôn đốc, và nhân viên thấy "đã được nhắc N lần". Giới hạn 1 lần/4 giờ tránh làm phiền.
  const nudgeTask = async (task) => {
    const last = task.nudged_at ? parseNowStr(task.nudged_at) : null;
    if (last && (new Date() - last) < REMINDER_COOLDOWN_MS) { showToast("Bạn vừa nhắc gần đây, vui lòng đợi thêm trước khi nhắc lại", "error"); return; }
    const n = (task.nudge_count || 0) + 1;
    const ok = await updateTask(task.id, { nudge_count: n, nudged_at: nowStr(), nudged_by: currentUser.full_name }, `Nhắc việc (lần ${n})`);
    if (ok) { showToast(`Đã nhắc ${getEmp(task.eid)?.name || "người thực hiện"} — ghi vào lịch sử nhiệm vụ`); setModal(m => (m && m.id === task.id) ? { ...m, nudge_count: n, nudged_at: nowStr(), nudged_by: currentUser.full_name } : m); }
    else showToast("Lỗi khi gửi nhắc, vui lòng thử lại", "error");
  };

  // ── Đề xuất & duyệt gia hạn deadline: nhân viên đề xuất ngày mới + lý do,
  // người giao việc duyệt đúng ngày đó hoặc rút ngắn hơn (bắt buộc nêu lý do), hoặc từ chối hẳn.
  const [extRequestModal, setExtRequestModal] = useState(null);
  const [extProposedDate, setExtProposedDate] = useState("");
  const [extReason, setExtReason] = useState("");
  const openExtRequestModal = t => { setExtRequestModal(t); setExtProposedDate(t.deadline); setExtReason(""); };
  const submitExtRequest = async () => {
    const task = extRequestModal;
    if (!extProposedDate || extProposedDate <= task.deadline) { showToast("Ngày đề xuất phải muộn hơn hạn chót hiện tại", "error"); return; }
    if (extReason.trim().length < 5) { showToast("Vui lòng nêu rõ lý do xin gia hạn", "error"); return; }
    const ok = await updateTask(task.id, { ext_proposed: extProposedDate, ext_reason: extReason.trim(), ext_requested_by: currentUser.full_name, ext_requested_at: nowStr() }, `Đề xuất gia hạn đến ${extProposedDate}: "${extReason.trim().slice(0, 60)}"`);
    if (!ok) return;
    showToast("Đã gửi đề xuất gia hạn tới người giao việc");
    setExtRequestModal(null); setExtProposedDate(""); setExtReason("");
  };

  const [extDecideModal, setExtDecideModal] = useState(null); // { task, mode: "approve" | "reject" }
  const [extDecideDate, setExtDecideDate] = useState("");
  const [extDecideNote, setExtDecideNote] = useState("");
  const openExtApprove = t => { setExtDecideModal({ task: t, mode: "approve" }); setExtDecideDate(t.ext_proposed); setExtDecideNote(""); };
  const openExtReject = t => { setExtDecideModal({ task: t, mode: "reject" }); setExtDecideDate(""); setExtDecideNote(""); };
  const confirmExtDecision = async () => {
    if (!extDecideModal) return;
    const task = extDecideModal.task;
    const clear = { ext_proposed: null, ext_reason: null, ext_requested_by: null, ext_requested_at: null };
    if (extDecideModal.mode === "reject") {
      if (extDecideNote.trim().length < 5) { showToast("Vui lòng nêu rõ lý do từ chối", "error"); return; }
      if (!await updateTask(task.id, clear, `Từ chối gia hạn (đề xuất ${task.ext_proposed}): "${extDecideNote.trim().slice(0, 80)}"`)) return;
      showToast("Đã từ chối đề xuất gia hạn");
    } else {
      if (!extDecideDate) { showToast("Vui lòng chọn ngày duyệt", "error"); return; }
      if (extDecideDate > task.ext_proposed) { showToast("Không thể duyệt ngày muộn hơn ngày nhân viên đề xuất", "error"); return; }
      const shorter = extDecideDate !== task.ext_proposed;
      if (shorter && extDecideNote.trim().length < 5) { showToast("Bạn chọn ngày ngắn hơn đề xuất, vui lòng nêu rõ lý do", "error"); return; }
      const label = shorter ? `Duyệt gia hạn rút ngắn còn ${extDecideDate} (đề xuất ${task.ext_proposed}): "${extDecideNote.trim().slice(0, 80)}"` : `Duyệt gia hạn đến ${extDecideDate}`;
      if (!await updateTask(task.id, { deadline: extDecideDate, ...clear }, label)) return;
      showToast("Đã duyệt gia hạn");
    }
    setExtDecideModal(null); setExtDecideDate(""); setExtDecideNote("");
  };

  const [ratingNote, setRatingNote] = useState("");
  const [lateNote, setLateNote] = useState("");
  const rateTask = async (id, rating) => { if (["tb", "kem"].includes(rating) && ratingNote.trim().length < 10) { showToast("Đánh giá Trung bình/Kém cần ghi rõ nhận xét (ít nhất 10 ký tự) để nhân viên biết cần cải thiện gì", "error"); return; } const up = { rating, rating_note: ratingNote, rated_by: currentUser.full_name, rated_at: nowStr() }; if (!await updateTask(id, up, `Đánh giá: ${RATING[rating]?.label}`)) return; setModal(m => m ? { ...m, ...up } : m); setRatingNote(""); };
  const setLateReasonFn = async (id, reason) => { const up = { late_reason: reason, late_note: lateNote }; if (!await updateTask(id, up, `Nguyên nhân trễ: ${LATE_REASONS.find(r => r.value === reason)?.label || reason}`)) return; setModal(m => m ? { ...m, ...up } : m); setLateNote(""); };
  // Checklist con trong 1 nhiệm vụ: mỗi mục { text, done }. Tick/bỏ tick tự cập nhật % tiến độ = done/total.
  // Người chủ trì, người phối hợp và quản lý đều sửa được (như cập nhật tiến độ). Không tự chuyển "hoàn thành".
  const updateChecklist = async (task, list) => {
    const total = list.length, doneN = list.filter(i => i.done).length;
    const up = { checklist: JSON.stringify(list) };
    // Thêm mục con ĐẦU TIÊN (chưa tick mục nào) không được kéo tiến độ nhập tay về 0%
    const hadItems = parseJSON(task.checklist, []).length > 0;
    if (total > 0 && (doneN > 0 || hadItems)) up.progress = Math.round(doneN / total * 100);
    const ok = await updateTask(task.id, up, null, { silent: true, skipGuard: true });
    if (ok) setModal(m => (m && m.id === task.id) ? { ...m, ...up } : m);
  };

  // Miễn phạt trễ khách quan (TP/PP/BGĐ): việc trễ vì lý do ngoài tầm kiểm soát → không trừ điểm phạt khi chấm.
  const toggleLateExcused = async (t) => { if (!judge(t)) { showToast("Không được tự miễn phạt trễ cho việc của mình — cần cấp trên quyết định", "error"); return; } const next = !t.late_excused; const up = { late_excused: next }; const ok = await updateTask(t.id, up, next ? "Miễn phạt trễ (lý do khách quan)" : "Bỏ miễn phạt trễ"); if (ok) { setModal(m => (m && m.id === t.id) ? { ...m, ...up } : m); showToast(next ? "Đã miễn phạt trễ — việc này coi như đúng hạn khi tính điểm" : "Đã bỏ miễn phạt trễ"); } };

  // ── Danh sách phái sinh: hiển thị, lọc, phân trang ──
  const visibleTasks = useMemo(() => (tasks || []).filter(t => !t.deleted && canSeeTask(t)), [tasks, canSeeTask]);
  const trashedTasks = useMemo(() => (tasks || []).filter(t => t.deleted && canSeeTask(t)), [tasks, canSeeTask]);
  // Việc nhân viên tự tạo còn CHỜ TP DUYỆT (pending_create) chưa phải việc chính thức -> tách riêng,
  // không tính vào danh sách/thống kê/chấm điểm cho tới khi được duyệt.
  const computedAll = useMemo(() => visibleTasks.filter(t => !t.pending_create && !t.create_rejected).map(t => ({ ...decorate(t), status: getStatus(t) })), [visibleTasks, decorate]);
  const pendingCreateTasks = useMemo(() => visibleTasks.filter(t => t.pending_create).map(decorate), [visibleTasks, decorate]);
  // BẰNG CHỨNG: việc nhân viên tự tạo đã bị lãnh đạo phòng TỪ CHỐI (giữ lại, không xóa). Phạm vi hiển thị
  // theo canSeeTask (nhân viên thấy việc của mình, quản lý thấy cả phòng, BGĐ thấy tất cả).
  const rejectedCreateTasks = useMemo(() => visibleTasks.filter(t => t.create_rejected).sort((a, b) => (b.create_rejected_at || "").localeCompare(a.create_rejected_at || "")), [visibleTasks]);
  const myPendingCreateApprovals = useMemo(() => pendingCreateTasks.filter(t => isDeptManagerOf(t) || ["admin", "director"].includes(currentUser?.role)), [pendingCreateTasks, currentUser, userDept]);
  const myOwnPendingCreate = useMemo(() => pendingCreateTasks.filter(t => t.eid === currentUser?.employee_id), [pendingCreateTasks, currentUser]);

  // ── Bộ lọc thời gian (Từ ngày...Đến ngày) theo hạn chót — dùng chung cho Dashboard & tab Nhiệm vụ ──
  // Không áp dụng cho thông báo/việc của tôi bên dưới để không "giấu" việc thật sự đang chờ xử lý.
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const computed = useMemo(() => {
    if (!dateFrom && !dateTo) return computedAll;
    return computedAll.filter(t => {
      if (!t.deadline) return false;
      if (dateFrom && t.deadline < dateFrom) return false;
      if (dateTo && t.deadline > dateTo) return false;
      return true;
    });
  }, [computedAll, dateFrom, dateTo]);

  // Bản TOÀN CỤC (không lọc theo quyền xem) — chỉ dùng cho Báo cáo/xếp hạng để mọi vai trò thấy
  // số liệu hiệu suất nhất quán, đầy đủ (khớp với dữ liệu Hỗ trợ/dự án vốn đã tải toàn cục).
  // KHÔNG áp bộ lọc ngày của Dashboard/Nhiệm vụ: nếu lọc, điểm KPI, phiếu xếp loại và chốt sổ sẽ sai.
  // KHÔNG dùng cho các danh sách thao tác — chúng vẫn giới hạn theo quyền qua "computed".
  const computedGlobal = useMemo(() => {
    return (tasks || []).filter(t => !t.deleted && !t.pending_create && !t.create_rejected).map(t => ({ ...decorate(t), status: getStatus(t) }));
  }, [tasks, decorate]);

  const stats = useMemo(() => { const s = computed.reduce((a, t) => { a.total += 1; a[t.status] = (a[t.status] || 0) + 1; return a; }, { total: 0, on_time: 0, nearly_due: 0, overdue: 0, pending_approval: 0, completed_late: 0, completed: 0, pending_create: 0 }); s.pending_create = pendingCreateTasks.length; return s; }, [computed, pendingCreateTasks]);
  // Cùng các chỉ số trên nhưng tính theo hệ số quy đổi trong Bảng KPI (việc chưa gắn sản phẩm = 0).
  const statsW = useMemo(() => {
    const r = computed.reduce((a, t) => { const wt = w(t); a.total += wt; a[t.status] = (a[t.status] || 0) + wt; return a; }, { total: 0, on_time: 0, nearly_due: 0, overdue: 0, pending_approval: 0, completed_late: 0, completed: 0, pending_create: 0 });
    r.pending_create = pendingCreateTasks.reduce((s, t) => s + w(t), 0);
    Object.keys(r).forEach(k => { r[k] = Math.round(r[k] * 100) / 100; });
    return r;
  }, [computed, pendingCreateTasks]);
  const deptChart = useMemo(() => DEPTS.map(d => { const dt = computed.filter(t => t.dept === d); return { name: d, "Trong hạn": dt.filter(t => t.status === "on_time").length, "Sắp hết hạn": dt.filter(t => t.status === "nearly_due").length, "Quá hạn": dt.filter(t => t.status === "overdue").length, "Chờ duyệt HT": dt.filter(t => t.status === "pending_approval").length, "Chờ duyệt tạo mới": pendingCreateTasks.filter(t => t.dept === d).length, "HT quá hạn": dt.filter(t => t.status === "completed_late").length, "Hoàn thành": dt.filter(t => t.status === "completed").length }; }), [computed, pendingCreateTasks]);

  const [fStatus, setFStatus] = useState("all");
  const [fDept, setFDept] = useState("all");
  const [fEid, setFEid] = useState("all");
  const [fAssignedByMe, setFAssignedByMe] = useState(false); // chỉ hiện nhiệm vụ do CHÍNH mình giao (tạo/chuyển tiếp) — giúp Trưởng phòng lọc riêng việc mình phải chịu trách nhiệm duyệt
  const [search, setSearch] = useState("");
  const [fSort, setFSort] = useState("urgency");
  // Việc định kỳ HẰNG NGÀY (~24 việc/ngày) mặc định ẨN khỏi danh sách để việc thật không bị chìm; bật lại bằng nút.
  const [showDaily, setShowDailyState] = useState(() => { try { return localStorage.getItem("qlcv_show_daily") === "1"; } catch { return false; } });
  const setShowDaily = v => { setShowDailyState(v); try { localStorage.setItem("qlcv_show_daily", v ? "1" : "0"); } catch { } };
  const dailyCount = useMemo(() => computed.filter(isDailyRecurring).length, [computed]);
  const [page, setPage] = useState(1);
  const filtered = useMemo(() => { const f = computed.filter(t => { if (!showDaily && isDailyRecurring(t)) return false; if (fStatus !== "all" && t.status !== fStatus) return false; if (fDept !== "all" && t.dept !== fDept) return false; if (fEid !== "all" && t.eid !== fEid) return false; if (fAssignedByMe && !isGiver(t)) return false; if (search) { const q = search.toLowerCase(); const empName = (getEmp(t.eid)?.name || "").toLowerCase(); const hit = t.title.toLowerCase().includes(q) || (t.description || "").toLowerCase().includes(q) || empName.includes(q); if (!hit) return false; } return true; }); if (fSort === "urgency") return [...f].sort((a, b) => (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9)); if (fSort === "deadline_asc") return [...f].sort((a, b) => a.deadline.localeCompare(b.deadline)); if (fSort === "deadline_desc") return [...f].sort((a, b) => b.deadline.localeCompare(a.deadline)); if (fSort === "newest") return [...f].sort((a, b) => (b.created || "").localeCompare(a.created || "")); return f; }, [computed, fStatus, fDept, fEid, fAssignedByMe, search, fSort, showDaily]);
  const totalPages = useMemo(() => Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)), [filtered]);
  const paged = useMemo(() => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [filtered, page]);

  // ── Thông báo phái sinh từ nhiệm vụ (luôn dựa trên TOÀN BỘ việc, không bị ảnh hưởng bởi bộ lọc thời gian) ──
  // Nhắc deadline: quản lý/BGĐ nhận cảnh báo toàn phòng; nhân viên chỉ nhận của việc MÌNH (dù nay xem được cả phòng),
  // tránh bị dội thông báo hạn chót của đồng nghiệp.
  const notifications = useMemo(() => { const deptWide = canSeeAll || ["manager", "deputy_manager", "manager_hcth"].includes(currentUser?.role); return computedAll.filter(t => (t.status === "overdue" || t.status === "nearly_due") && (deptWide || t.eid === currentUser?.employee_id || parseJSON(t.collab_eids, []).includes(currentUser?.employee_id))).sort((a, b) => (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9)); }, [computedAll, currentUser, canSeeAll]);
  // Việc chờ chấm điểm: người giao (created_by_id) với việc thường; TP/PP với việc nhân viên tự tạo (self_created)
  const unratedTasks = useMemo(() => computedAll.filter(t => t.status === "completed" && !t.rating && (routedToMe(t) || (judge(t) && (t.self_created ? isDeptManagerOf(t) : t.created_by_id === currentUser?.id)))), [computedAll, currentUser, userDept, users, employees]);
  const suspiciousTasks = useMemo(() => canCreate ? computedAll.filter(t => t.suspicious_completion && !t.rating) : [], [computedAll, canCreate]);
  // Nhiệm vụ thường đang chờ CHÍNH người xem duyệt (để hiện trong 🔔 thông báo, khác với "myPendingApprovals" của Nhiệm vụ khác)
  // Việc nhân viên tự tạo → định tuyến sang Trưởng/Phó phòng duyệt (isDeptManagerOf), không phải người tạo.
  const myPendingTaskApprovals = useMemo(() => computedAll.filter(t => t.status === "pending_approval" && (isAssigner(t) || routedToMe(t) || (t.self_created && isDeptManagerOf(t) && judge(t)) || isDelegatedApprover(t))), [computedAll, currentUser, delegations, userDept, users, employees]);
  const myPendingExtRequests = useMemo(() => computedAll.filter(t => t.ext_proposed && (isAssigner(t) || routedToMe(t) || (t.self_created && isDeptManagerOf(t) && judge(t)) || isDelegatedApprover(t))), [computedAll, currentUser, delegations, userDept, users, employees]);

  const seenKey = currentUser ? `qlcv_seen_${currentUser.username}` : null;
  const markSeen = () => {}; // giữ để tương thích chữ ký gọi cũ; trạng thái xem nay lưu ở viewed_at trên server
  const myAssignedTasks = useMemo(() => currentUser?.employee_id ? computedAll.filter(t => t.eid === currentUser.employee_id && !t.deleted) : [], [computedAll, currentUser]);
  // "Chưa xem" dựa trên viewed_at lưu ở server (không phải localStorage) để đúng trên mọi thiết bị
  const myNewTasks = useMemo(() => myAssignedTasks.filter(t => !t.viewed_at && !t.completed), [myAssignedTasks]);
  const myOverdueTasks = useMemo(() => myAssignedTasks.filter(t => t.status === "overdue"), [myAssignedTasks]);
  const myNewTaskIds = useMemo(() => new Set(myNewTasks.map(t => t.id)), [myNewTasks]);

  return {
    canSeeTask, canEditTask, canDeleteTask, canUpdateProgress, canRequestCompletion, canRate, canApprove, canForward, canSetLateReason, canProposeExtension,
    addTask, updateTask,
    forwardModal, setForwardModal, forwardEid, setForwardEid, forwardTask,
    deleteConfirm, setDeleteConfirm, deleteTaskFn, restoreTaskFn, purgeTaskFn,
    isSuspiciousCompletion, toggleDone, confirmCompletion,
    completionNoteModal, setCompletionNoteModal, completionNote, setCompletionNote, completionFiles, setCompletionFiles,
    approveModal, setApproveModal, approveRating, setApproveRating, approveNote, setApproveNote, openApproveModal, confirmApproveCompletion,
    rejectCompletionRequest, remindApproval, nudgeTask, canEditOwnSelfTask, updateChecklist,
    extRequestModal, setExtRequestModal, extProposedDate, setExtProposedDate, extReason, setExtReason, openExtRequestModal, submitExtRequest,
    extDecideModal, setExtDecideModal, extDecideDate, setExtDecideDate, extDecideNote, setExtDecideNote, openExtApprove, openExtReject, confirmExtDecision,
    ratingNote, setRatingNote, lateNote, setLateNote, rateTask, setLateReasonFn, toggleLateExcused,
    visibleTasks, trashedTasks, computed, computedGlobal, stats, statsW, deptChart,
    dateFrom, setDateFrom, dateTo, setDateTo,
    fStatus, setFStatus, fDept, setFDept, fEid, setFEid, fAssignedByMe, setFAssignedByMe, search, setSearch, fSort, setFSort, showDaily, setShowDaily, dailyCount, page, setPage,
    filtered, paged, totalPages,
    notifications, unratedTasks, suspiciousTasks, myPendingTaskApprovals, myPendingExtRequests,
    seenKey, markSeen, myAssignedTasks, myNewTasks, myOverdueTasks, myNewTaskIds,
    pendingCreateTasks, myPendingCreateApprovals, myOwnPendingCreate, approveCreateTask, settleTaskKpi, rejectCreateTask, rejectedCreateTasks,
  };
}
