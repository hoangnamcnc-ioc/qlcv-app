import { useState, useMemo } from "react";
import { KPI_DEFAULT, KPI_SCHEMA, KPI_GROUPS, KPI_GLOBAL_DEFAULT, kpiCfgFor, normalizeKpiCfg, validateKpiCfg, normalizeKpiGlobal, validateKpiGlobal } from "../kpiConfig";
import { staffScore, managerScore } from "../scoring";
import { ViMonth } from "./ViDate";

const SAMPLE_COMMON = { total: 26, from: "center" }; // ví dụ trong tài liệu
const mkItems = (n, status, rating = "tot") => Array.from({ length: n }, () => ({ status, rating, weight: 1 }));
const curMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const fmtYm = s => s.split("-").reverse().join("/");

// Tab "Cấu hình KPI": chỉnh hệ số điểm, áp dụng từ tháng chọn (các tháng trước giữ nguyên). Chỉ Admin/Giám đốc sửa.
export default function KpiConfig({ versions, canEdit, onSave, kpiGlobal, onSaveGlobal, card, inp }) {
  const [gd, setGd] = useState(null);
  const gcur = gd || kpiGlobal || KPI_GLOBAL_DEFAULT;
  const gnum = { gradingStart: gcur.gradingStart, excellent: Number(gcur.excellent), good: Number(gcur.good), pass: Number(gcur.pass), annualHours: Number(gcur.annualHours), excellentHoursPct: Number(gcur.excellentHoursPct) };
  const gerrs = validateKpiGlobal(gnum);
  const gchanged = Object.keys(KPI_GLOBAL_DEFAULT).some(k => String(gnum[k]) !== String((kpiGlobal || KPI_GLOBAL_DEFAULT)[k]));
  const [from, setFrom] = useState(curMonth());
  const base = useMemo(() => { const [y, m] = from.split("-").map(Number); return kpiCfgFor(versions, y, m); }, [versions, from]);
  const [draft, setDraft] = useState(null); // null = chưa sửa → hiện hệ số đang áp dụng cho tháng chọn
  const cfg = draft || base;
  const num = c => Object.fromEntries(KPI_SCHEMA.map(f => [f.k, Number(c[f.k])]));
  const errs = validateKpiCfg(num(cfg));
  const changed = KPI_SCHEMA.some(f => Number(cfg[f.k]) !== base[f.k]);
  const [sample, setSample] = useState({ ok: 8, late: 3, over: 2, days: 2, redo: 1 });
  const sampleItems = [
    ...Array.from({ length: sample.ok }, (_, i) => ({ status: "completed", weight: 1, rework: i < sample.redo ? 1 : 0 })),
    ...Array.from({ length: sample.late }, () => ({ status: "completed_late", weight: 1, lateDays: sample.days })),
    ...Array.from({ length: sample.over }, () => ({ status: "overdue", weight: 1 })),
  ];
  const next = errs.length ? null : normalizeKpiCfg(num(cfg));
  const before = staffScore(sampleItems, base, SAMPLE_COMMON), after = next && staffScore(sampleItems, next, SAMPLE_COMMON);
  const mBefore = managerScore(sampleItems, 1, null, base, SAMPLE_COMMON), mAfter = next && managerScore(sampleItems, 1, null, next, SAMPLE_COMMON);
  const nBox = { width: 64, padding: "5px 6px", border: "1px solid #d1d5db", borderRadius: 6, fontSize: 13, textAlign: "right" };
  const hist = [...(versions || [])].reverse();
  const canSave = canEdit && !errs.length && changed;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ ...card, padding: 16 }}>
        <div style={{ fontSize: 13, color: "#374151", marginBottom: 10 }}>
          Chỉnh các <b>hệ số</b> của công thức điểm hiệu suất. Mỗi lần lưu có <b>"áp dụng từ tháng"</b>: các tháng trước đó giữ nguyên hệ số cũ nên điểm đã chốt không bị đổi.
        </div>
        <label style={{ fontSize: 12.5, color: "#374151" }}>Áp dụng từ tháng:{" "}
          <ViMonth value={from} disabled={!canEdit} onChange={e => { if (e.target.value) { setFrom(e.target.value); setDraft(null); } }} style={{ ...inp, width: 160, display: "inline-block" }} />
        </label>
        {Object.entries(KPI_GROUPS).map(([g, title]) => (
          <div key={g} style={{ marginTop: 14 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#4338ca", marginBottom: 6 }}>{title}</div>
            {KPI_SCHEMA.filter(f => f.g === g).map(f => (
              <div key={f.k} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderBottom: "1px solid #f1f5f9", flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ fontSize: 13 }}>{f.label}</div>
                  {f.hint && <div style={{ fontSize: 11, color: "#9ca3af" }}>{f.hint}</div>}
                </div>
                <input type="number" min={f.min} max={f.max} step={f.step} value={cfg[f.k]} disabled={!canEdit}
                  onChange={e => setDraft({ ...cfg, [f.k]: e.target.value })} style={{ ...nBox, borderColor: Number(cfg[f.k]) !== KPI_DEFAULT[f.k] ? "#6366f1" : "#d1d5db" }} />
                <span style={{ fontSize: 11, color: "#9ca3af", width: 74 }}>mặc định {KPI_DEFAULT[f.k]}</span>
              </div>
            ))}
          </div>
        ))}
        {errs.length > 0 && <div style={{ marginTop: 10, fontSize: 12.5, color: "#b91c1c" }}>{errs.map((e, i) => <div key={i}>⚠ {e}</div>)}</div>}
        {canEdit ? (
          <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
            <button disabled={!canSave} onClick={async () => { await onSave(from, next); setDraft(null); }}
              style={{ padding: "9px 16px", border: "none", borderRadius: 8, background: canSave ? "#4f46e5" : "#c7d2fe", color: "#fff", fontWeight: 600, fontSize: 13, cursor: canSave ? "pointer" : "default" }}>
              💾 Lưu, áp dụng từ {fmtYm(from)}
            </button>
            <button onClick={() => setDraft({ ...KPI_DEFAULT })} style={{ padding: "9px 14px", border: "1px solid #d1d5db", borderRadius: 8, background: "#f9fafb", fontSize: 13, cursor: "pointer" }}>↺ Khôi phục mặc định</button>
            {draft && <button onClick={() => setDraft(null)} style={{ padding: "9px 14px", border: "1px solid #d1d5db", borderRadius: 8, background: "#fff", fontSize: 13, cursor: "pointer" }}>Bỏ thay đổi</button>}
          </div>
        ) : <div style={{ marginTop: 10, fontSize: 12, color: "#9ca3af" }}>Chỉ Admin/Giám đốc được thay đổi.</div>}
      </div>

      <div style={{ ...card, padding: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>🏅 Mốc & ngưỡng xếp loại (áp dụng chung cho mọi tháng)</div>
        <div style={{ fontSize: 11.5, color: "#9ca3af", marginBottom: 8 }}>Đổi mốc bắt đầu sẽ thêm/bớt các tháng được đưa vào Xếp loại; đổi ngưỡng sẽ đổi xếp loại cuối kỳ (tính lại theo điểm đã chốt).</div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12.5, alignItems: "center" }}>
          <label>Bắt đầu tính xếp loại từ: <ViMonth disabled={!canEdit} value={gcur.gradingStart} onChange={e => e.target.value && setGd({ ...gcur, gradingStart: e.target.value })} style={{ ...inp, width: 150, display: "inline-block" }} /></label>
          {[["excellent", "Xuất sắc ≥"], ["good", "Tốt ≥"], ["pass", "Hoàn thành ≥"]].map(([k, l]) => (
            <label key={k}>{l} <input type="number" min={0} max={100} disabled={!canEdit} value={gcur[k]} onChange={e => setGd({ ...gcur, [k]: e.target.value })} style={nBox} /></label>
          ))}
          <label>Định mức giờ công/năm <input type="number" min={1000} max={2500} disabled={!canEdit} value={gcur.annualHours} onChange={e => setGd({ ...gcur, annualHours: e.target.value })} style={{ ...nBox, width: 80 }} /></label>
          <label title="Chỉ cảnh báo ở bảng Xếp loại, không đổi xếp loại. 0 = tắt">Cảnh báo Xuất sắc khi giờ hoàn thành dưới <input type="number" min={0} max={150} disabled={!canEdit} value={gcur.excellentHoursPct} onChange={e => setGd({ ...gcur, excellentHoursPct: e.target.value })} style={nBox} />% định mức</label>
        </div>
        {gerrs.length > 0 && <div style={{ marginTop: 8, fontSize: 12.5, color: "#b91c1c" }}>{gerrs.map((e, i) => <div key={i}>⚠ {e}</div>)}</div>}
        {canEdit && <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <button disabled={gerrs.length > 0 || !gchanged} onClick={async () => { await onSaveGlobal(normalizeKpiGlobal(gnum)); setGd(null); }} style={{ padding: "8px 14px", border: "none", borderRadius: 8, background: gerrs.length || !gchanged ? "#c7d2fe" : "#4f46e5", color: "#fff", fontWeight: 600, fontSize: 13, cursor: gerrs.length || !gchanged ? "default" : "pointer" }}>💾 Lưu mốc & ngưỡng</button>
          <button onClick={() => setGd({ ...KPI_GLOBAL_DEFAULT })} style={{ padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: 8, background: "#f9fafb", fontSize: 13, cursor: "pointer" }}>↺ Mặc định</button>
        </div>}
      </div>

      <div style={{ ...card, padding: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>🧪 Xem thử điểm (không lưu gì)</div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 12.5, alignItems: "center" }}>
          {[["ok", "Đúng hạn"], ["late", "Hoàn thành trễ"], ["days", "Số ngày chậm mỗi việc trễ"], ["over", "Quá hạn chưa xong"], ["redo", "Việc đúng hạn bị làm lại 1 lần"]].map(([k, l]) => (
            <label key={k}>{l}: <input type="number" min={0} max={60} value={sample[k]} onChange={e => setSample(s => ({ ...s, [k]: Math.max(0, Math.min(60, Number(e.target.value) || 0)) }))} style={{ ...nBox, width: 52 }} /></label>
          ))}
        </div>
        <div style={{ marginTop: 10, fontSize: 13 }}>
          Nhân viên: <b>{before.perfScore}</b> điểm → <b style={{ color: after && after.perfScore !== before.perfScore ? "#4338ca" : "inherit" }}>{after ? after.perfScore : "—"}</b>
          {"  ·  "}Trưởng/Phó phòng (phòng 1 người): <b>{mBefore.perfScore}</b> → <b>{mAfter ? mAfter.perfScore : "—"}</b>
        </div>
        <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 4 }}>Giả sử điểm tiêu chí chung 26/30. Trái = hệ số đang áp dụng cho tháng đã chọn, phải = hệ số anh đang nhập.</div>
      </div>

      <div style={{ ...card, padding: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>🕘 Lịch sử thay đổi</div>
        {!hist.length && <div style={{ fontSize: 12.5, color: "#9ca3af" }}>Chưa có thay đổi — đang dùng hệ số mặc định cho mọi tháng.</div>}
        {hist.map(v => {
          const diff = KPI_SCHEMA.filter(f => v.cfg?.[f.k] !== undefined && Number(v.cfg[f.k]) !== KPI_DEFAULT[f.k]).map(f => `${f.label}: ${v.cfg[f.k]}`);
          return (
            <div key={v.from} style={{ padding: "6px 0", borderBottom: "1px solid #f1f5f9", fontSize: 12.5 }}>
              <b>Từ {fmtYm(v.from)}</b> <span style={{ color: "#9ca3af" }}>· {v.by || "?"} · {v.at ? new Date(v.at).toLocaleString("vi-VN") : ""}</span>
              <div style={{ color: "#6b7280", fontSize: 11.5 }}>{diff.length ? "Khác mặc định: " + diff.join("; ") : "= mặc định"}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
