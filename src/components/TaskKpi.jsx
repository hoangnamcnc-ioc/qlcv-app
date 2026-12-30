import { useState } from "react";
import { CatalogPicker } from "./KpiCatalog";
import { HOUR_LEVELS, DIFF_LEVELS, DEPT_MAX_HOURS, MIN_MAIN_PCT, taskPreview, estTotalHours, vnNum, kpiProblem, sharesOf, mainPct, shareProblem, hasEst, isEstSettled, qtyOf } from "../taskKpi";
import { isTop } from "../approvalRules";

const lbl = { fontSize: 12, color: "#6b7280", display: "block", marginBottom: 4 };

// Phần KPI của form giao việc / tự tạo việc / duyệt việc tự tạo: đột xuất, sản phẩm, số lượng; chưa có mã thì chọn mức giờ + độ khó.
export function TaskKpiForm({ items, dept, data, patch, inp, user }) {
  const item = (items || []).find(i => i.code === data.catalog_code);
  const p = taskPreview(data, item), hasCat = !!data.catalog_code;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, border: "1px solid #e5e7eb", borderRadius: 10, padding: 10 }}>
      <label style={{ fontSize: 12.5, color: "#374151", display: "flex", gap: 6, alignItems: "center" }}>
        <input type="checkbox" checked={!!data.adhoc} onChange={e => patch({ adhoc: e.target.checked })} /> ⚡ Việc đột xuất (phát sinh ngoài kế hoạch). Có mã phù hợp thì vẫn chọn mã.
      </label>
      <CatalogPicker items={items} dept={dept} value={data.catalog_code} inp={inp} noneLabel="— Không có mã phù hợp: chọn giờ và độ khó bên dưới —"
        onPick={it => patch(it ? { catalog_code: it.code, catalog_group: null, weight: it.coef } : { catalog_code: null })} />
      {!hasCat && (
        <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 8, padding: "8px 10px", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 12, color: "#92400e" }}>Việc <b>chưa có trong Bảng KPI</b>: chọn giờ làm cho 1 sản phẩm và độ khó. Lãnh đạo chốt thì việc mới được tính điểm.</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <label><span style={lbl}>Số giờ cho 1 sản phẩm *</span><select value={data.est_hours || ""} onChange={e => patch({ est_hours: e.target.value ? Number(e.target.value) : null })} style={inp}>
              <option value="">— Chọn —</option>
              {data.est_hours > 0 && !HOUR_LEVELS.includes(Number(data.est_hours)) && <option value={data.est_hours}>{vnNum(data.est_hours)} giờ</option>}
              {HOUR_LEVELS.map(h => <option key={h} value={h}>{vnNum(h)} giờ{h >= 8 ? ` (${h / 8} ngày)` : ""}</option>)}</select></label>
            <label><span style={lbl}>Độ khó *</span><select value={data.est_difficulty || ""} onChange={e => patch({ est_difficulty: e.target.value ? Number(e.target.value) : null })} style={inp}>
              <option value="">— Chọn —</option>{DIFF_LEVELS.map(([v, l]) => <option key={v} value={v}>{vnNum(v)} · {l}</option>)}</select></label>
          </div>
          <label><span style={lbl}>Lý do phát sinh và sản phẩm đầu ra *</span><textarea rows={2} value={data.kpi_reason || ""} onChange={e => patch({ kpi_reason: e.target.value })} placeholder="Ví dụ: Sở yêu cầu gấp; đầu ra là bảng tổng hợp số liệu 15 xã" style={{ ...inp, resize: "vertical" }} /></label>
          <div style={{ fontSize: 11.5, color: "#92400e" }}>Việc trên 40 giờ thì chia giai đoạn, mỗi giai đoạn giao một việc.</div>
        </div>
      )}
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ fontSize: 12.5, color: "#374151" }}>Số lượng{item?.output ? ` (${item.output})` : ""}: <input type="number" min={1} max={1000} step={1} value={data.qty ?? 1} onChange={e => patch({ qty: e.target.value === "" ? "" : Number(e.target.value) })} style={{ ...inp, width: 80, display: "inline-block" }} /></label>
        {p && <div style={{ fontSize: 12.5, color: "#4338ca" }}>{p.estimated ? "≈ " : ""}{vnNum(p.unitHours)} giờ × {p.qty} = <b>{vnNum(p.hours)} giờ</b> · hệ số {vnNum(p.unitCoef)} × {p.qty} = <b>{vnNum(p.coef)}</b></div>}
      </div>
      {p?.estimated && <div style={{ fontSize: 11.5, color: "#9ca3af" }}>Số giờ là ước tính theo hệ số, vì mã này chưa có giờ công trong Bảng KPI.</div>}
      {!isTop(user) && estTotalHours(data) > DEPT_MAX_HOURS && <div style={{ fontSize: 12, color: "#b45309" }}>⚠️ Tổng trên {DEPT_MAX_HOURS} giờ: Ban Giám đốc chốt thì việc mới được tính điểm.</div>}
    </div>
  );
}

// Chia phần trăm khối lượng cho người phối hợp (cả nhóm 100%).
export function CollabShares({ data, patch, getEmp, inp }) {
  const s = sharesOf(data); let ids = []; try { ids = JSON.parse(data.collab_eids || "[]"); } catch { /* dữ liệu lỗi: coi như không có */ }
  ids = ids.filter(i => i !== data.eid);
  if (!ids.length) return null;
  if (!s) return <div style={{ marginTop: 8, fontSize: 12, color: "#6b7280" }}>Việc cũ: mỗi người phối hợp được tính thêm ½ hệ số.</div>;
  const main = mainPct(data), bad = shareProblem(data);
  return (
    <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px dashed #e5e7eb", fontSize: 12.5 }}>
      <div style={{ marginBottom: 6, color: "#6b7280" }}>Phần việc của từng người (cả nhóm 100%, tính vào điểm khi việc hoàn thành)</div>
      <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}><span>👤 {getEmp(data.eid)?.name || "Người thực hiện"} (chính)</span><b style={{ color: main < MIN_MAIN_PCT ? "#b91c1c" : "#15803d" }}>{main}%</b></div>
      {ids.map(id => <label key={id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "3px 0" }}><span>{getEmp(id)?.name || id}</span>
        <span><input type="number" min={1} max={90} step={5} value={s[id] ?? ""} onChange={e => patch({ collab_shares: JSON.stringify({ ...s, [id]: e.target.value === "" ? null : Math.max(0, Math.min(100, Math.round(Number(e.target.value)))) }) })} style={{ ...inp, width: 70, display: "inline-block", textAlign: "right" }} /> %</span></label>)}
      {bad && <div style={{ color: "#b91c1c", fontSize: 12, marginTop: 4 }}>{bad}</div>}
    </div>
  );
}

// Lãnh đạo xác nhận hoặc sửa mã, số lượng, giờ, độ khó trước khi duyệt việc tự tạo / chốt giờ.
export function KpiConfirm({ task, items, inp, user, label, onOk, children }) {
  const [d, setD] = useState({ catalog_code: task.catalog_code || null, weight: task.weight, adhoc: !!task.adhoc, qty: qtyOf(task), est_hours: task.est_hours ?? null, est_difficulty: task.est_difficulty ?? null, kpi_reason: task.kpi_reason || "" });
  const [busy, setBusy] = useState(false);
  const bad = kpiProblem(d);
  return (
    <div>
      <TaskKpiForm items={items} dept={task.dept} data={d} patch={pt => setD(x => ({ ...x, ...pt }))} inp={inp} user={user} />
      {bad && <div style={{ fontSize: 12, color: "#b45309", marginTop: 6 }}>{bad}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        <button disabled={!!bad || busy} onClick={async () => { setBusy(true); try { await onOk(d); } finally { setBusy(false); } }} style={{ fontSize: 13, padding: "8px 16px", border: "none", borderRadius: 8, background: bad || busy ? "#a7f3d0" : "#16a34a", color: "#fff", cursor: bad ? "not-allowed" : "pointer", fontWeight: 600 }}>{label}</button>
        {children}
      </div>
    </div>
  );
}

// Nhãn khối lượng của việc (danh sách, chi tiết).
const tag = (bg, col, bd) => ({ fontSize: 11, background: bg, color: col, border: `1px solid ${bd}`, padding: "2px 8px", borderRadius: 8 });
export function TaskKpiTags({ t, small }) {
  const q = qtyOf(t), f = small ? { fontSize: 10.5, padding: "1px 6px" } : {};
  return <>
    {t.adhoc && <span title="Việc đột xuất" style={{ ...tag("#fff7ed", "#c2410c", "#fed7aa"), ...f }}>⚡ Đột xuất</span>}
    {t.catalog_code && t.weight > 0 ? !small && <span style={tag("#eef2ff", "#4338ca", "#e0e7ff")}>📚 {t.catalog_code} · hệ số {q > 1 ? `${vnNum(t.unit_coef ?? t.weight / q)} × ${q} = ` : ""}{vnNum(t.weight)}</span>
      : isEstSettled(t) ? !small && <span title={`Chốt: ${t.kpi_set_by}`} style={tag("#eef2ff", "#4338ca", "#e0e7ff")}>⏱ {vnNum(t.est_hours)} giờ, độ khó {vnNum(t.est_difficulty)}{q > 1 ? ` × ${q}` : ""} · hệ số {vnNum(t.weight)}</span>
      : hasEst(t) ? <span title="Lãnh đạo chưa chốt giờ và độ khó nên việc chưa được tính điểm" style={{ ...tag("#fffbeb", "#92400e", "#fde68a"), ...f }}>⏱ Chờ chốt giờ{small ? "" : ", chưa tính điểm"}</span>
      : <span title="Chưa gắn sản phẩm trong Bảng KPI nên chưa được tính điểm. Người quản lý bấm Sửa để gắn." style={{ ...tag("#fffbeb", "#92400e", "#fde68a"), ...f }}>📚 {small ? "Chưa gắn KPI" : "Chưa gắn sản phẩm KPI, chưa tính điểm"}</span>}
  </>;
}
