import { TaskKpiTags, KpiConfirm } from "./TaskKpi";
import { hasEst, canSettle, estTotalHours, vnNum, sharesOf, collabPct, DEPT_MAX_HOURS } from "../taskKpi";
import { useState } from "react";
import { DEPT_COLOR, RATING, LATE_REASONS } from "../constants";
import { parseJSON, getFileIcon, getPreviewUrl, forceDownload, fmtDate } from "../helpers";
import { ProgressBar, RatingBadge, Chip, PChip } from "./ui";
import { aiEnabled, aiSummarizeComments } from "../aiIntent";
import { askPrompt } from "../dialog";

// Tiêu đề khối bình luận + nút "✨ Tóm tắt" (AI) khi luồng trao đổi dài (≥4 bình luận) để người mới vào nắm nhanh.
// Markdown nhẹ: chỉ xử lý **in đậm** và gạch đầu dòng, không chèn HTML thô.
function CommentSummary({ title, list }) {
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const run = async () => {
    setBusy(true); setErr("");
    const r = await aiSummarizeComments(title, list);
    setBusy(false);
    if (r) setText(r); else setErr("AI chưa tóm tắt được lúc này. Bạn thử lại sau nhé.");
  };
  const bold = line => line.split(/\*\*(.+?)\*\*/g).map((part, i) => i % 2 ? <b key={i}>{part}</b> : part);
  return (
    <>
      <div style={{ fontSize: 12, color: "#9ca3af", marginBottom: 8, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span>💬 Bình luận ({list.length})</span>
        {aiEnabled && list.length >= 4 && <button onClick={run} disabled={busy} style={{ padding: "2px 10px", border: "1px solid #c7d2fe", borderRadius: 6, background: "#eef2ff", color: "#4338ca", cursor: busy ? "default" : "pointer", fontSize: 11.5, fontWeight: 600 }}>{busy ? "⏳ Đang tóm tắt…" : text ? "✨ Tóm tắt lại" : "✨ Tóm tắt"}</button>}
      </div>
      {err && <div style={{ fontSize: 12, color: "#b45309", marginBottom: 8 }}>{err}</div>}
      {text && (
        <div style={{ background: "#f5f3ff", border: "1px solid #ddd6fe", borderRadius: 8, padding: "10px 12px", marginBottom: 10, fontSize: 12.5, lineHeight: 1.6, color: "#312e81" }}>
          {text.split("\n").filter(l => l.trim()).map((l, i) => <div key={i} style={{ paddingLeft: /^\s*[-•]/.test(l) ? 10 : 0 }}>{bold(l)}</div>)}
          <div style={{ fontSize: 10.5, color: "#7c3aed", marginTop: 4 }}>✨ Do AI tóm tắt từ các bình luận bên dưới — chỉ để tham khảo.</div>
        </div>
      )}
    </>
  );
}

const IMG_EXT = ["jpg", "jpeg", "png", "gif", "webp"];
const isImageFile = name => IMG_EXT.includes((name || "").split(".").pop().toLowerCase());

export default function TaskModal({
  modal, setModal,
  isMobile, inp,
  currentUser,
  getEmp, getTask,
  canEditTask, canDeleteTask, canRate, canApprove, canForward, canSetLateReason, canUpdateProgress, canRequestCompletion, canProposeExtension,
  canCreate,
  comments, commentText, setCommentText, commentFiles, setCommentFiles, commentLoading,
  addComment, uploadFiles, uploadingFiles,
  updateTask,
  toggleDone,
  openApproveModal, rejectCompletionRequest, remindApproval, nudgeTask,
  openExtRequestModal, openExtApprove, openExtReject,
  rateTask, ratingNote, setRatingNote,
  setLateReasonFn, lateNote, setLateNote, toggleLateExcused,
  openEditTask, canEditOwnSelfTask, updateChecklist,
  setDeleteConfirm,
  setForwardModal, setForwardEid,
  loadComments,
  isDeptManager, approveCreateTask, rejectCreateTask,
  kpiColOk, kpiCatalog, settleTaskKpi,
}) {
  const [previewImg, setPreviewImg] = useState(null);
  const [chkText, setChkText] = useState("");
  if (!modal) return null;
  // Nhiệm vụ định kỳ HÀNG NGÀY (theo tần suất của mẫu): việc nhanh, làm/chưa làm → bỏ thanh tiến độ % và checklist.
  const isDaily = !!modal.is_daily;
  const rejectBtn = <button onClick={async () => { const r = await askPrompt("Lý do từ chối (BẮT BUỘC — sẽ được ghi lại làm bằng chứng, tối thiểu 5 ký tự):", ""); if (r !== null) rejectCreateTask(modal.id, r.trim()); }} style={{ fontSize: 13, padding: "8px 16px", border: "1px solid #fca5a5", borderRadius: 8, background: "#fff0f0", color: "#dc2626", cursor: "pointer", fontWeight: 600 }}>❌ Từ chối</button>;
  const waitSettle = kpiColOk && hasEst(modal) && !modal.kpi_set_by && !modal.pending_create && !modal.create_rejected;


  return (
    <div onClick={() => setModal(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: isMobile ? "12px 8px" : 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 12, width: "100%", maxWidth: 540, maxHeight: isMobile ? "95vh" : "90vh", overflowY: "auto", boxShadow: "0 8px 32px rgba(0,0,0,0.18)", display: "flex", flexDirection: "column" }}>
        {isMobile && <div style={{ display: "flex", justifyContent: "center", padding: "10px 0 4px" }}><div style={{ width: 36, height: 4, background: "#d1d5db", borderRadius: 4 }} /></div>}
        <div style={{ padding: "14px 18px", borderBottom: "1px solid #e5e7eb", display: "flex", justifyContent: "space-between", alignItems: "center", position: "sticky", top: 0, background: "#fff", zIndex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontWeight: 600, fontSize: 15 }}>Chi tiết</span>
            {modal.template_id && <span style={{ fontSize: 11, background: "#e0e7ff", color: "#4338ca", padding: "2px 8px", borderRadius: 8 }}>🔄 Định kỳ</span>}
            <TaskKpiTags t={modal} />
          </div>
          <button onClick={() => setModal(null)} style={{ background: "#f3f4f6", border: "none", cursor: "pointer", fontSize: 18, color: "#374151", width: isMobile ? 36 : 28, height: isMobile ? 36 : 28, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>✕</button>
        </div>

        <div style={{ padding: 18, flex: 1 }}>
          {modal.create_rejected && (
            <div style={{ marginBottom: 12, padding: "12px 14px", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#b91c1c", marginBottom: 4 }}>🚫 Việc tự tạo đã bị TỪ CHỐI — lưu làm bằng chứng</div>
              <div style={{ fontSize: 12.5, color: "#7f1d1d" }}>Người tự tạo: <b>{getEmp(modal.eid)?.name || modal.created_by_name}</b> · Người từ chối: <b>{modal.create_rejected_by || "—"}</b>{modal.create_rejected_at ? ` · ${modal.create_rejected_at}` : ""}</div>
              {modal.create_reject_reason && <div style={{ fontSize: 12.5, marginTop: 6, fontStyle: "italic", color: "#991b1b", background: "#fee2e2", padding: "6px 10px", borderRadius: 6 }}>Lý do: "{modal.create_reject_reason}"</div>}
            </div>
          )}
          {modal.pending_create && (
            isDeptManager ? (
              <div style={{ marginBottom: 12, padding: "12px 14px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "#15803d", marginBottom: 8 }}>🆕 {getEmp(modal.eid)?.name || modal.created_by_name} tự tạo việc này — cần bạn duyệt</div>
                {kpiColOk
                  ? <><div style={{ fontSize: 12, color: "#166534", marginBottom: 6 }}>Kiểm tra lại mã, số lượng, giờ và độ khó, sửa nếu chưa đúng rồi duyệt.</div>
                    <KpiConfirm key={modal.id} task={modal} items={kpiCatalog} inp={inp} user={currentUser} label="✅ Xác nhận và duyệt" onOk={d => approveCreateTask(modal.id, d)}>{rejectBtn}</KpiConfirm></>
                  : <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button onClick={() => approveCreateTask(modal.id)} style={{ fontSize: 13, padding: "8px 16px", border: "none", borderRadius: 8, background: "#16a34a", color: "#fff", cursor: "pointer", fontWeight: 600 }}>✅ Duyệt việc này</button>{rejectBtn}</div>}
              </div>
            ) : (
              <div style={{ marginBottom: 12, padding: "10px 14px", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10, fontSize: 12.5, color: "#92400e" }}>⏳ Việc bạn tự tạo đang <b>chờ Trưởng phòng duyệt</b> — chưa tính vào công việc chính thức cho tới khi được duyệt.</div>
            )
          )}
          {waitSettle && (canSettle(currentUser, getEmp(modal.eid), modal)
            ? <div style={{ marginBottom: 12, padding: "12px 14px", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "#92400e", marginBottom: 8 }}>⏱ Việc chưa có mã, cần bạn chốt giờ và độ khó để được tính điểm</div>
                <KpiConfirm key={modal.id} task={modal} items={kpiCatalog} inp={inp} user={currentUser} label="✅ Chốt" onOk={d => settleTaskKpi(modal.id, d)} />
              </div>
            : <div style={{ marginBottom: 12, padding: "10px 14px", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10, fontSize: 12.5, color: "#92400e" }}>⏱ {vnNum(modal.est_hours)} giờ, độ khó {vnNum(modal.est_difficulty)}: đang chờ <b>{estTotalHours(modal) > DEPT_MAX_HOURS ? "Ban Giám đốc" : "cấp trên"}</b> chốt, chưa tính điểm.</div>)}
          <div style={{ fontWeight: 600, fontSize: 16, marginBottom: 8 }}>{modal.title}</div>
          {hasEst(modal) && modal.kpi_reason && <div style={{ fontSize: 12.5, color: "#92400e", marginBottom: 8 }}>📝 Lý do và đầu ra: {modal.kpi_reason}{modal.kpi_set_by ? ` (${modal.kpi_set_by} chốt lúc ${modal.kpi_set_at || "—"})` : ""}</div>}
          {modal.description && <div style={{ fontSize: 13, color: "#6b7280", marginBottom: 14 }}>{modal.description}</div>}

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, fontSize: 13, marginBottom: 14 }}>
            {[
              ["Phòng ban", <span style={{ background: DEPT_COLOR[modal.dept] + "22", color: DEPT_COLOR[modal.dept], padding: "2px 7px", borderRadius: 8, fontSize: 12 }}>{modal.dept}</span>],
              ["Giao cho", <div>{getEmp(modal.eid)?.name || "–"}{canEditTask(modal) && (modal.viewed_at ? <div title={`Đã xem lúc ${modal.viewed_at}`} style={{ fontSize: 11, color: "#15803d", marginTop: 2 }}>👁️ Đã xem lúc {modal.viewed_at}</div> : <div style={{ fontSize: 11, color: "#b91c1c", marginTop: 2 }}>🔴 Chưa xem</div>)}</div>],
              ["Ưu tiên", <PChip p={modal.prio} />],
              ["Hạn chót", <span style={{ color: modal.status === "overdue" ? "#b91c1c" : "#111", fontWeight: modal.status === "overdue" ? 600 : 400 }}>{fmtDate(modal.deadline)}</span>],
              ["Trạng thái", modal.pending_create ? <span style={{ background: "#dcfce7", color: "#15803d", fontSize: 12, padding: "2px 8px", borderRadius: 12, whiteSpace: "nowrap" }}>🆕 Chờ duyệt tạo</span> : <Chip s={modal.status} />],
              ["Ngày tạo", fmtDate(modal.created) || "–"],
            ].map(([k, v]) => (
              <div key={k}><div style={{ fontSize: 11, color: "#9ca3af", marginBottom: 3 }}>{k}</div><div>{v}</div></div>
            ))}
          </div>

          {modal.depends_on && getTask && (() => {
            const dep = getTask(modal.depends_on);
            if (!dep || dep.deleted) return null;
            return (
              <div onClick={() => { setModal(dep); loadComments(dep.id); }} style={{ marginBottom: 14, padding: "10px 14px", borderRadius: 10, cursor: "pointer", background: dep.completed ? "#f0fdf4" : "#fff7ed", border: "1px solid " + (dep.completed ? "#bbf7d0" : "#fed7aa") }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: dep.completed ? "#15803d" : "#9a3412" }}>⛓ Phụ thuộc — {dep.completed ? "việc chờ đã hoàn thành ✓" : "đang chờ việc này hoàn thành trước"}</div>
                <div style={{ fontSize: 12.5, color: "#374151", marginTop: 3 }}>{dep.title} <span style={{ color: "#9ca3af" }}>(bấm để mở)</span></div>
              </div>
            );
          })()}

          {!modal.completed && (modal.ext_proposed || canProposeExtension(modal)) && (
            <div style={{ marginBottom: 14, padding: "12px 14px", background: modal.ext_proposed ? "#eff6ff" : "#f8fafc", borderRadius: 10, border: "1px solid " + (modal.ext_proposed ? "#bfdbfe" : "#e5e7eb") }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: modal.ext_proposed ? "#1d4ed8" : "#374151", marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>📅 Gia hạn deadline</div>
              {modal.ext_proposed ? (
                <>
                  <div style={{ fontSize: 12, color: "#1d4ed8" }}>{modal.ext_requested_by} đề xuất gia hạn đến <b>{fmtDate(modal.ext_proposed)}</b> lúc {modal.ext_requested_at}</div>
                  {modal.ext_reason && <div style={{ fontSize: 12, color: "#1e3a8a", marginTop: 6, fontStyle: "italic", background: "#dbeafe", padding: "6px 10px", borderRadius: 6 }}>"{modal.ext_reason}"</div>}
                  {canApprove(modal) ? (
                    <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                      <button onClick={() => openExtApprove(modal)} style={{ flex: 1, padding: "8px", background: "#059669", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600 }}>✅ Duyệt gia hạn</button>
                      <button onClick={() => openExtReject(modal)} style={{ flex: 1, padding: "8px", border: "1px solid #fca5a5", borderRadius: 8, background: "#fff0f0", color: "#dc2626", cursor: "pointer", fontSize: 13 }}>✖ Từ chối</button>
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: "#9ca3af", marginTop: 8 }}>Chờ người giao việc duyệt</div>
                  )}
                </>
              ) : (
                <button onClick={() => openExtRequestModal(modal)} style={{ padding: "6px 12px", border: "1px solid #93c5fd", borderRadius: 7, background: "#eff6ff", color: "#1d4ed8", cursor: "pointer", fontSize: 12, fontWeight: 600 }}>📅 Đề xuất gia hạn</button>
              )}
            </div>
          )}

          {modal.forwarded_by && (
            <div style={{ marginBottom: 14, padding: "10px 14px", background: "#eff6ff", borderRadius: 10, border: "1px solid #bfdbfe" }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#1d4ed8", marginBottom: 8 }}>↪ Chuỗi giao việc</div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
                {modal.created_by_name && <><span style={{ background: "#fff", border: "1px solid #bfdbfe", padding: "3px 10px", borderRadius: 20, color: "#1e40af" }}>👤 {modal.created_by_name} <span style={{ color: "#9ca3af", fontSize: 11 }}>(giao gốc)</span></span><span style={{ color: "#93c5fd" }}>→</span></>}
                <span style={{ background: "#fff", border: "1px solid #bfdbfe", padding: "3px 10px", borderRadius: 20, color: "#1e40af" }}>👤 {modal.forwarded_by} <span style={{ color: "#9ca3af", fontSize: 11 }}>(chuyển tiếp)</span></span>
                <span style={{ color: "#93c5fd" }}>→</span>
                <span style={{ background: "#dbeafe", border: "1px solid #93c5fd", padding: "3px 10px", borderRadius: 20, color: "#1e3a8a", fontWeight: 600 }}>👤 {getEmp(modal.eid)?.name || "–"} <span style={{ fontWeight: 400, fontSize: 11 }}>(thực hiện)</span></span>
              </div>
            </div>
          )}

          {parseJSON(modal.collab_eids, []).length > 0 && (
            <div style={{ marginBottom: 14, padding: "10px 14px", background: "#f0fdf4", borderRadius: 10, border: "1px solid #bbf7d0" }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#15803d", marginBottom: 8 }}>👥 Phối hợp / Phụ trách</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: modal.collab_note ? 8 : 0 }}>
                {parseJSON(modal.collab_eids, []).map(id => {
                  const emp = getEmp(id);
                  return emp ? <span key={id} style={{ background: "#fff", border: "1px solid #bbf7d0", color: "#15803d", fontSize: 12, padding: "3px 10px", borderRadius: 20, display: "inline-flex", alignItems: "center", gap: 4 }}><span style={{ width: 6, height: 6, borderRadius: "50%", background: DEPT_COLOR[emp.dept] || "#16a34a" }} />{emp.name} <span style={{ color: "#9ca3af", fontSize: 11 }}>({emp.dept})</span>{sharesOf(modal) && <b>{collabPct(modal, id)}%</b>}</span> : null;
                })}
              </div>
              {modal.collab_note && <div style={{ fontSize: 12, color: "#166534", background: "#dcfce7", padding: "6px 10px", borderRadius: 6 }}>📝 {modal.collab_note}</div>}
            </div>
          )}

          <div style={{ marginBottom: 14 }}>
            {isDaily ? (
              (!modal.completed && !modal.completion_requested && canRequestCompletion(modal)) ? (
                <button onClick={() => toggleDone(modal)} style={{ width: "100%", padding: "10px", background: "#059669", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600 }}>✅ Đánh dấu đã làm</button>
              ) : (!modal.completed && !modal.completion_requested) ? (
                <div style={{ fontSize: 12, color: "#9ca3af", fontStyle: "italic" }}>🔄 Nhiệm vụ hàng ngày — chỉ người thực hiện/quản lý đánh dấu hoàn thành.</div>
              ) : null
            ) : (
              <ProgressBar value={modal.progress || 0} editable={!modal.completed && !modal.completion_requested && !!(canCreate || currentUser.employee_id === modal.eid || parseJSON(modal.collab_eids, []).includes(currentUser.employee_id))} onChange={async v => { if (v === 100) { toggleDone(modal); return; } await updateTask(modal.id, { progress: v }, `Cập nhật tiến độ: ${v}%`); setModal(t => ({ ...t, progress: v })); }} />
            )}
          </div>

          {/* Checklist con — tick mục sẽ tự cập nhật % tiến độ (không dùng cho nhiệm vụ hàng ngày) */}
          {updateChecklist && !isDaily && (() => {
            const list = parseJSON(modal.checklist, []);
            const canChk = canUpdateProgress(modal) && !modal.completed && !modal.completion_requested;
            if (list.length === 0 && !canChk) return null;
            const doneN = list.filter(i => i.done).length;
            const setList = nl => updateChecklist(modal, nl);
            return (
              <div style={{ marginBottom: 14, border: "1px solid #e5e7eb", borderRadius: 10, overflow: "hidden" }}>
                <div style={{ padding: "8px 12px", background: "#f8fafc", borderBottom: "1px solid #e5e7eb", display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600 }}>✅ Mục con {list.length > 0 && <span style={{ color: "#6b7280", fontWeight: 400 }}>({doneN}/{list.length})</span>}</div>
                <div style={{ padding: 8 }}>
                  {list.map((it, i) => (
                    <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 6px" }}>
                      <input type="checkbox" checked={!!it.done} disabled={!canChk} onChange={() => setList(list.map((x, xi) => xi === i ? { ...x, done: !x.done } : x))} style={{ width: 15, height: 15, flexShrink: 0 }} />
                      <span style={{ flex: 1, fontSize: 13, textDecoration: it.done ? "line-through" : "none", color: it.done ? "#9ca3af" : "#374151", wordBreak: "break-word" }}>{it.text}</span>
                      {canChk && <button onClick={() => setList(list.filter((_, xi) => xi !== i))} style={{ background: "none", border: "none", cursor: "pointer", color: "#dc2626", fontSize: 13, flexShrink: 0 }}>✕</button>}
                    </div>
                  ))}
                  {list.length === 0 && <div style={{ fontSize: 12, color: "#9ca3af", padding: "2px 6px" }}>Chưa có mục con nào — thêm để chia nhỏ nhiệm vụ.</div>}
                  {canChk && (
                    <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                      <input value={chkText} onChange={e => setChkText(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && chkText.trim()) { setList([...list, { text: chkText.trim(), done: false }]); setChkText(""); } }} placeholder="Thêm mục con rồi Enter…" style={{ ...inp, flex: 1 }} />
                      <button onClick={() => { if (chkText.trim()) { setList([...list, { text: chkText.trim(), done: false }]); setChkText(""); } }} style={{ padding: "6px 12px", background: "#4f46e5", color: "#fff", border: "none", borderRadius: 7, cursor: "pointer", fontSize: 12, flexShrink: 0 }}>+ Thêm</button>
                    </div>
                  )}
                  {list.length > 0 && <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 6 }}>💡 Tiến độ % tự cập nhật theo số mục đã tick.</div>}
                </div>
              </div>
            );
          })()}

          {/* Nhắc việc: trưởng phòng/người giao đôn đốc người thực hiện; mọi người thấy số lần đã nhắc */}
          {!modal.completed && (modal.nudge_count > 0 || (canEditTask(modal) && modal.status !== "pending_approval" && modal.eid && modal.eid !== currentUser.employee_id)) && (
            <div style={{ marginBottom: 14, padding: "10px 14px", background: "#fff7ed", borderRadius: 10, border: "1px solid #fed7aa", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <div style={{ fontSize: 12, color: "#9a3412" }}>
                {modal.nudge_count > 0
                  ? <>🔔 Đã nhắc <b>{modal.nudge_count}</b> lần{modal.nudged_at ? ` · gần nhất ${modal.nudged_at}` : ""}{modal.nudged_by ? ` · bởi ${modal.nudged_by}` : ""}</>
                  : <>Chậm tiến độ? Đôn đốc người thực hiện — mỗi lần nhắc được ghi vào lịch sử.</>}
              </div>
              {canEditTask(modal) && modal.status !== "pending_approval" && modal.eid && modal.eid !== currentUser.employee_id && (
                <button onClick={() => nudgeTask(modal)} style={{ padding: "6px 12px", border: "1px solid #fb923c", borderRadius: 7, background: "#fff", color: "#9a3412", cursor: "pointer", fontSize: 12, fontWeight: 600, flexShrink: 0 }}>🔔 Nhắc việc</button>
              )}
            </div>
          )}

          {!modal.completed && !modal.completion_requested && (() => {
            const last = parseJSON(modal.history, []).filter(h => /^(Trả lại làm lại|Yêu cầu duyệt hoàn thành)/.test(h.action || "")).pop();
            return last?.action.startsWith("Trả lại làm lại") ? (
              <div style={{ marginBottom: 14, padding: "10px 14px", background: "#fff5f5", borderRadius: 10, border: "1px solid #fca5a5", fontSize: 12.5, color: "#991b1b" }}>↩ <b>{last.by}</b> đã trả việc này lại: {last.action.replace(/^Trả lại làm lại: /, "")}</div>
            ) : null;
          })()}

          {modal.status === "pending_approval" && (
            <div style={{ marginBottom: 14, padding: "12px 14px", background: "#fffbeb", borderRadius: 10, border: "2px solid #fbbf24" }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#92400e", marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>📨 Đang chờ duyệt hoàn thành</div>
              <div style={{ fontSize: 12, color: "#92400e" }}>{modal.requested_by} yêu cầu duyệt lúc {modal.requested_at}</div>
              {modal.completion_note && <div style={{ fontSize: 12, color: "#78350f", marginTop: 6, fontStyle: "italic", background: "#fef3c7", padding: "6px 10px", borderRadius: 6 }}>"{modal.completion_note}"</div>}
              {modal.reminder_at && <div style={{ fontSize: 11.5, color: "#92400e", marginTop: 6 }}>🔔 Đã nhắc duyệt lúc {modal.reminder_at}</div>}
              {canApprove(modal) ? (
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <button onClick={() => { openApproveModal(modal); setModal(null); }} style={{ flex: 1, padding: "8px", background: "#059669", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600 }}>✅ Duyệt & đánh giá</button>
                  <button onClick={() => { rejectCompletionRequest(modal); setModal(null); }} style={{ flex: 1, padding: "8px", border: "1px solid #fca5a5", borderRadius: 8, background: "#fff0f0", color: "#dc2626", cursor: "pointer", fontSize: 13 }}>↩ Trả lại</button>
                </div>
              ) : (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 12, color: "#9ca3af" }}>Chờ người giao việc duyệt</div>
                  {(currentUser?.employee_id === modal.eid || modal.requested_by === currentUser?.full_name) && (
                    <button onClick={() => remindApproval(modal)} style={{ marginTop: 8, padding: "6px 12px", border: "1px solid #fbbf24", borderRadius: 7, background: "#fff", color: "#92400e", cursor: "pointer", fontSize: 12, fontWeight: 600 }}>🔔 Nhắc duyệt</button>
                  )}
                </div>
              )}
            </div>
          )}

          {modal.status === "completed" && !modal.rating && canRate(modal) && (
            <div style={{ marginBottom: 10, padding: "10px 14px", background: "linear-gradient(135deg,#fef9c3,#fde68a)", borderRadius: 10, border: "2px solid #f59e0b", display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 20, flexShrink: 0 }}>⭐</span>
              <div><div style={{ fontWeight: 700, fontSize: 12, color: "#92400e" }}>Bạn chưa đánh giá nhiệm vụ này!</div><div style={{ fontSize: 11, color: "#92400e", marginTop: 1 }}>Vui lòng đánh giá kết quả bên dưới để hoàn tất quy trình.</div></div>
            </div>
          )}

          {modal.status === "completed" && (
            <div style={{ marginBottom: 14, padding: "12px 14px", background: modal.rating ? "#f8fafc" : "#fffbeb", borderRadius: 10, border: "1px solid " + (modal.rating ? "#e5e7eb" : "#fde68a") }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 10, display: "flex", alignItems: "center", gap: 8 }}>⭐ Đánh giá kết quả{modal.rating && <RatingBadge r={modal.rating} />}{modal.rated_by && <span style={{ fontSize: 11, color: "#9ca3af" }}>bởi {modal.rated_by}</span>}</div>
              {canRate(modal) && (<>
                <div style={{ display: "flex", gap: 8, marginBottom: modal.rating ? 0 : 8 }}>
                  {Object.entries(RATING).map(([key, r]) => (
                    <button key={key} onClick={() => rateTask(modal.id, key)} style={{ flex: 1, padding: "8px 6px", border: "2px solid " + (modal.rating === key ? r.col : "#e5e7eb"), borderRadius: 8, background: modal.rating === key ? r.bg : "#fff", cursor: "pointer", fontSize: 13, fontWeight: modal.rating === key ? 700 : 400, color: modal.rating === key ? r.col : "#6b7280", display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}><span style={{ fontSize: 18 }}>{r.icon}</span>{r.label}</button>
                  ))}
                </div>
                {!modal.rating && <input value={ratingNote} onChange={e => setRatingNote(e.target.value)} placeholder="Ghi chú (không bắt buộc)..." style={inp} />}
                {modal.rating_note && <div style={{ fontSize: 12, color: "#6b7280", marginTop: 6, fontStyle: "italic" }}>"{modal.rating_note}"</div>}
              </>)}
              {!canRate(modal) && !modal.rating && <div style={{ fontSize: 12, color: "#9ca3af" }}>{modal.created_by_id ? "Chỉ người giao việc mới được đánh giá" : "Chờ lãnh đạo đánh giá"}</div>}
            </div>
          )}

          {(modal.status === "overdue" || modal.status === "completed_late" || (modal.late_reason && modal.late_reason !== "")) && (
            <div style={{ marginBottom: 14, padding: "12px 14px", background: "#fff5f5", borderRadius: 10, border: "1px solid #fca5a5" }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#b91c1c", marginBottom: 8 }}>🔴 Nguyên nhân trễ hạn</div>
              {modal.late_reason ? (
                <div>
                  <div style={{ fontSize: 13, color: "#374151", fontWeight: 500 }}>{LATE_REASONS.find(r => r.value === modal.late_reason)?.label}</div>
                  {modal.late_note && <div style={{ fontSize: 12, color: "#6b7280", marginTop: 4, fontStyle: "italic" }}>"{modal.late_note}"</div>}
                  {canSetLateReason(modal) && <button onClick={() => { updateTask(modal.id, { late_reason: "", late_note: "" }, "Xóa nguyên nhân trễ"); setModal(m => ({ ...m, late_reason: "", late_note: "" })); }} style={{ marginTop: 8, fontSize: 11, color: "#9ca3af", background: "none", border: "none", cursor: "pointer", textDecoration: "underline" }}>Thay đổi</button>}
                </div>
              ) : (
                canSetLateReason(modal) && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {LATE_REASONS.map(r => <button key={r.value} onClick={() => setLateReasonFn(modal.id, r.value)} style={{ padding: "5px 12px", border: "1px solid #fca5a5", borderRadius: 20, background: "#fff", color: "#b91c1c", cursor: "pointer", fontSize: 12 }}>{r.label}</button>)}
                    </div>
                    <input value={lateNote} onChange={e => setLateNote(e.target.value)} placeholder="Ghi chú thêm..." style={inp} />
                  </div>
                )
              )}
              {!canSetLateReason(modal) && !modal.late_reason && <div style={{ fontSize: 12, color: "#9ca3af" }}>Nhân viên chưa khai báo</div>}
              {canEditTask(modal) && toggleLateExcused && (
                <label style={{ display: "flex", alignItems: "flex-start", gap: 8, marginTop: 10, paddingTop: 10, borderTop: "1px dashed #fca5a5", fontSize: 12.5, color: "#374151", cursor: "pointer" }}>
                  <input type="checkbox" checked={!!modal.late_excused} onChange={() => toggleLateExcused(modal)} style={{ width: 15, height: 15, marginTop: 1, flexShrink: 0 }} />
                  <span>✅ Trễ khách quan — <b>miễn phạt</b> khi tính điểm {modal.late_excused ? <span style={{ color: "#15803d", fontWeight: 600 }}>(đang áp dụng: coi như đúng hạn, không trừ điểm)</span> : <span style={{ color: "#9ca3af" }}>(dành cho lý do ngoài tầm kiểm soát của người thực hiện)</span>}</span>
                </label>
              )}
            </div>
          )}

          {parseJSON(modal.attachments, []).length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 12, color: "#9ca3af", marginBottom: 8 }}>📎 File đính kèm</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {parseJSON(modal.attachments, []).map((att, i) => (
                  isImageFile(att.name) ? (
                    <div key={i} onClick={() => setPreviewImg(att)} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: "#f1f5f9", borderRadius: 8, cursor: "pointer", color: "#1e40af", fontSize: 13 }}>
                      <span style={{ fontSize: 18 }}>🖼️</span>
                      <span style={{ flex: 1, whiteSpace: "normal", wordBreak: "break-word" }}>{att.name}</span>
                      <span style={{ fontSize: 11, color: "#6b7280", flexShrink: 0 }}>👁️ Xem trước</span>
                    </div>
                  ) : (
                    <a key={i} href={getPreviewUrl(att.url, att.name)} target="_blank" rel="noopener noreferrer" style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: "#f1f5f9", borderRadius: 8, textDecoration: "none", color: "#1e40af", fontSize: 13 }}>
                      <span style={{ fontSize: 18 }}>{att.url && att.url.startsWith("http") && !att.url.includes("supabase") ? "🔗" : getFileIcon(att.name)}</span>
                      <span style={{ flex: 1, whiteSpace: "normal", wordBreak: "break-word" }}>{att.name}</span>
                      {att.url && att.url.includes("supabase") && <span onClick={e => { e.preventDefault(); e.stopPropagation(); forceDownload(att.url, att.name); }} title="Tải về máy" style={{ fontSize: 13, color: "#4f46e5", flexShrink: 0, padding: "2px 4px" }}>⬇ Tải</span>}
                      <span style={{ fontSize: 11, color: "#6b7280", flexShrink: 0 }}>{att.url && att.url.startsWith("http") && !att.url.includes("supabase") ? "↗" : "👁️"}</span>
                    </a>
                  )
                ))}
              </div>
            </div>
          )}

          {parseJSON(modal.history, []).length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 12, color: "#9ca3af", marginBottom: 8 }}>🔄 Lịch sử</div>
              <div style={{ maxHeight: 100, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
                {parseJSON(modal.history, []).map((h, i) => (
                  <div key={i} style={{ fontSize: 12, padding: "5px 10px", background: "#f8fafc", borderRadius: 6, borderLeft: "3px solid #6366f1" }}>
                    <span style={{ color: "#4338ca", fontWeight: 500 }}>{h.action}</span><span style={{ color: "#9ca3af", marginLeft: 8 }}>— {h.by} · {h.at}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <CommentSummary key={modal.id} title={modal.title} list={comments[modal.id] || []} />
            <div style={{ maxHeight: 180, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
              {commentLoading && <div style={{ fontSize: 12, color: "#9ca3af", textAlign: "center" }}>Đang tải…</div>}
              {(comments[modal.id] || []).length === 0 && !commentLoading && <div style={{ fontSize: 12, color: "#9ca3af", textAlign: "center", padding: 8 }}>Chưa có bình luận</div>}
              {(comments[modal.id] || []).map(c => {
                const d = new Date(c.created_at);
                const timeStr = isNaN(d) ? c.created_at : d.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
                const files = parseJSON(c.attachments, []);
                return (
                  <div key={c.id} style={{ padding: "8px 12px", background: c.user_name === currentUser.full_name ? "#eef2ff" : "#f9fafb", borderRadius: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                      <span style={{ fontWeight: 600, fontSize: 12, color: c.user_name === currentUser.full_name ? "#4338ca" : "#374151" }}>{c.user_name}</span>
                      <span style={{ fontSize: 11, color: "#9ca3af" }}>{timeStr}</span>
                    </div>
                    {c.content && <div style={{ fontSize: 13 }}>{c.content}</div>}
                    {files.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>{files.map((f, i) => (
                      <span key={i} style={{ display: "inline-flex", alignItems: "stretch", background: "#fff", border: "1px solid #d1d5db", borderRadius: 6, fontSize: 11, overflow: "hidden", maxWidth: "100%" }}>
                        <a href={getPreviewUrl(f.url, f.name)} target="_blank" rel="noreferrer" title="Mở xem" style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 8px", color: "#4f46e5", textDecoration: "none", minWidth: 0 }}>📎 <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span></a>
                        {f.url && <button type="button" onClick={e => { e.preventDefault(); e.stopPropagation(); forceDownload(f.url, f.name); }} title="Tải về máy" style={{ border: "none", borderLeft: "1px solid #e5e7eb", background: "#eef2ff", color: "#4338ca", cursor: "pointer", padding: "3px 8px", fontSize: 11, fontWeight: 600, whiteSpace: "nowrap" }}>⬇ Tải</button>}
                      </span>
                    ))}</div>}
                  </div>
                );
              })}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {commentFiles.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {commentFiles.map((f, i) => <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "#eef2ff", border: "1px solid #c7d2fe", borderRadius: 6, padding: "2px 8px", fontSize: 11, color: "#4338ca" }}>📎 {f.name}<button onClick={() => setCommentFiles(p => p.filter((_, idx) => idx !== i))} style={{ background: "none", border: "none", cursor: "pointer", color: "#9ca3af", fontSize: 13, padding: 0 }}>✕</button></span>)}
                </div>
              )}
              <div style={{ display: "flex", gap: 8 }}>
                <label style={{ display: "flex", alignItems: "center", padding: "7px 10px", border: "1px solid #d1d5db", borderRadius: 7, cursor: "pointer", background: "#f9fafb", fontSize: 14, flexShrink: 0 }} title="Đính kèm file">📎
                  <input type="file" multiple style={{ display: "none" }} disabled={uploadingFiles} onChange={async e => { const fl = Array.from(e.target.files); if (!fl.length) return; const up = await uploadFiles(fl, commentFiles); setCommentFiles(up); e.target.value = ""; }} />
                </label>
                <input value={commentText} onChange={e => setCommentText(e.target.value)} onKeyDown={e => e.key === "Enter" && !e.shiftKey && addComment(modal.id)} placeholder={uploadingFiles ? "Đang upload..." : "Bình luận… (Enter gửi)"} style={{ ...inp, flex: 1 }} />
                <button onClick={() => addComment(modal.id)} style={{ padding: "7px 14px", background: "#4f46e5", color: "#fff", border: "none", borderRadius: 7, cursor: "pointer", fontSize: 13 }}>Gửi</button>
              </div>
            </div>
          </div>
        </div>

        <div style={{ padding: "12px 18px", borderTop: "1px solid #e5e7eb", display: "flex", justifyContent: "space-between", position: "sticky", bottom: 0, background: "#fff" }}>
          <div style={{ display: "flex", gap: 8 }}>
            {modal.completed && canEditTask(modal) && <button onClick={() => { if (toggleDone(modal)) setModal(null); }} style={{ padding: "7px 14px", border: "1px solid #d1d5db", borderRadius: 7, background: "#f9fafb", cursor: "pointer", fontSize: 12, color: "#6b7280" }}>↩ Bỏ HT</button>}
            {!modal.completed && !modal.completion_requested && !modal.pending_create && canRequestCompletion(modal) && <button onClick={() => { if (toggleDone(modal)) setModal(null); }} style={{ padding: "7px 14px", border: "1px solid #fbbf24", borderRadius: 7, background: "#fffbeb", cursor: "pointer", fontSize: 12, color: "#92400e", fontWeight: 600 }}>📨 Yêu cầu hoàn thành</button>}
            {canForward(modal) && <button onClick={() => { setForwardModal(modal); setForwardEid(""); setModal(null); }} style={{ padding: "7px 14px", border: "1px solid #93c5fd", borderRadius: 7, background: "#eff6ff", cursor: "pointer", fontSize: 12, color: "#1d4ed8" }}>↪ Chuyển tiếp</button>}
            {(canEditTask(modal) || (canEditOwnSelfTask && canEditOwnSelfTask(modal))) && <button onClick={() => { openEditTask(modal); setModal(null); }} title={canEditTask(modal) ? "Chỉnh sửa" : "Sửa việc bạn tự tạo (khi chưa gửi duyệt)"} style={{ padding: "7px 14px", border: "1px solid #d1d5db", borderRadius: 7, background: "#f9fafb", cursor: "pointer", fontSize: 12 }}>✏️</button>}
          </div>
          {canDeleteTask(modal) && <button onClick={() => { setDeleteConfirm(modal.id); setModal(null); }} style={{ padding: "7px 14px", border: "1px solid #fca5a5", borderRadius: 7, background: "#fff0f0", cursor: "pointer", fontSize: 12, color: "#dc2626" }}>🗑️ Xóa</button>}
          {!canDeleteTask(modal) && ["manager", "manager_hcth"].includes(currentUser?.role) && canEditTask(modal) && <span style={{ fontSize: 11, color: "#9ca3af", alignSelf: "center", textAlign: "right" }}>Việc đã xong hoặc quá hạn: chỉ Ban Giám đốc xóa được</span>}
        </div>
      </div>

      {previewImg && (
        <div onClick={e => { e.stopPropagation(); setPreviewImg(null); }} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", zIndex: 200, padding: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", width: "100%", maxWidth: 900, marginBottom: 10 }}>
            <span style={{ color: "#fff", fontSize: 13 }}>{previewImg.name}</span>
            <div style={{ display: "flex", gap: 12 }}>
              <a href={previewImg.url} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} style={{ color: "#fff", fontSize: 13, textDecoration: "underline" }}>⬇ Tải về</a>
              <button onClick={() => setPreviewImg(null)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 22, color: "#fff", lineHeight: 1 }}>✕</button>
            </div>
          </div>
          <img src={previewImg.url} alt={previewImg.name} onClick={e => e.stopPropagation()} style={{ maxWidth: "100%", maxHeight: "80vh", borderRadius: 8, objectFit: "contain" }} />
        </div>
      )}
    </div>
  );
}
