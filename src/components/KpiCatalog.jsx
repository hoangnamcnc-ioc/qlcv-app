import { useState, useMemo } from "react";
import { DIFFICULTY_CRITERIA, difficultyCoef, STANDARD_POINT } from "../kpiFramework";
import { DEPTS, deptLabel } from "../constants";
import { askConfirm } from "../dialog";
import { vnNum, estCoef, taskPreview } from "../taskKpi";
import { catalogOptions } from "../catalogPick";

const GROUPS = ["N0", "N1", "N2", "N3", "N4", "N5"];
const norm = s => String(s || "").toLowerCase();

// Chọn SẢN PHẨM CHUẨN khi tạo việc: gắn hệ số quy đổi (tính điểm KPI theo khối lượng quy đổi).
export function CatalogPicker({ items, current, dept, value, onPick, inp, initialQuery = "", noneLabel = "— Chưa chọn (chưa tính điểm KPI) —" }) {
  const [q, setQ] = useState(initialQuery);
  const groups = useMemo(() => catalogOptions(items, dept, q, deptLabel(dept)), [items, dept, q]), list = groups.flatMap(g => g.items);
  if (!items?.length) return null;
  const cur = items.find(i => i.code === value) || current; // current: mã đã gắn trước đây nhưng ngoài danh sách của form
  return (
    <div style={{ background: "#f8fafc", border: "1px solid #e5e7eb", borderRadius: 8, padding: "8px 10px" }}>
      <div style={{ fontSize: 12, color: "#6b7280", marginBottom: 4 }}>📚 Sản phẩm trong Bảng KPI {cur && <b style={{ color: "#4338ca" }}>· hệ số {cur.coef}{cur.hours > 0 ? ` · ${String(cur.hours).replace(".", ",")} giờ` : ""}</b>}</div>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Gõ để tìm sản phẩm chuẩn…" style={{ ...inp, marginBottom: 4 }} />
      <select value={value || ""} onChange={e => onPick(items.find(i => i.code === e.target.value) || null)} style={inp}>
        <option value="">{noneLabel}</option>
        {cur && !list.some(i => i.code === cur.code) && <option value={cur.code}>{cur.code} · {cur.name} (hệ số {cur.coef})</option>}
        {groups.map(g => <optgroup key={g.label} label={`${g.label} (${g.items.length})`}>{g.items.map(i => <option key={i.code} value={i.code}>{i.code} · {i.name.slice(0, 70)} (hệ số {i.coef})</option>)}</optgroup>)}
      </select>
      <div style={{ fontSize: 11.5, color: list.length ? "#6b7280" : "#b45309", marginTop: 4 }}>{list.length ? `${list.length} sản phẩm${q ? " khớp từ khóa" : ""}. ` : "Không có sản phẩm nào khớp, thử từ khóa ngắn hơn. "}{!dept && "Chọn người thực hiện để hiện thêm mã riêng của phòng."}</div>
    </div>
  );
}

const GROUP_HINT = { N1: "đơn giản, lặp lại, có biểu mẫu", N2: "chuyên môn thường xuyên, có quy trình", N3: "nghiên cứu, báo cáo chuyên đề", N4: "xây dựng văn bản quy phạm, kế hoạch mới", N5: "chiến lược, đề án lớn" };

// Phần KPI trong form tạo việc: đánh dấu ĐỘT XUẤT, chọn SẢN PHẨM CHUẨN; không có trong danh mục thì chọn NHÓM N1–N5 để đề nghị Giám đốc bổ sung vào Bảng KPI (chưa có hệ số nên chưa tính điểm).
export function TaskKpiFields({ items, dept, data, patch, inp, groupOk }) {
  const hasCat = !!data.catalog_code;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {groupOk && <label style={{ fontSize: 12, color: "#6b7280", display: "flex", gap: 6, alignItems: "center" }}>
        <input type="checkbox" checked={!!data.adhoc} onChange={e => patch({ adhoc: e.target.checked })} /> ⚡ Việc đột xuất (phát sinh ngoài kế hoạch — nên chọn nhóm "CH.DX" trong danh mục)
      </label>}
      <CatalogPicker key={data.adhoc ? "dx" : "n"} items={items} dept={dept} value={data.catalog_code} inp={inp} initialQuery={data.adhoc ? "đột xuất" : ""}
        onPick={it => patch(it ? { catalog_code: it.code, catalog_group: null, weight: it.coef } : { catalog_code: null })} />
      {groupOk && !hasCat && (
        <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 8, padding: "8px 10px" }}>
          <div style={{ fontSize: 12, color: "#92400e", marginBottom: 4 }}>Việc <b>không có trong Bảng KPI</b>: chọn nhóm để đề nghị Giám đốc bổ sung. Việc <b>chưa được tính điểm</b> cho tới khi sản phẩm được đưa vào Bảng KPI.</div>
          <select value={data.catalog_group || ""} onChange={e => patch({ catalog_group: e.target.value || null })} style={inp}>
            <option value="">— Chọn nhóm N1–N5 —</option>
            {["N1", "N2", "N3", "N4", "N5"].map(g => <option key={g} value={g}>{g} — {GROUP_HINT[g]}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}

// Sản phẩm KPI của 1 BƯỚC (dự án / việc khác). Chưa chọn thì bước chưa được tính điểm.
export function StepKpiFields({ items, dept, draft, patch, inp }) {
  return <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
    <CatalogPicker items={items} dept={dept} value={draft.catalog_code} inp={inp} onPick={it => patch(it ? { catalog_code: it.code, coef: it.coef, grp: null } : { catalog_code: null, coef: null, grp: null, qty: 1 })} />
    {draft.catalog_code && <QtyField value={draft.qty} item={items?.find(i => i.code === draft.catalog_code)} inp={inp} onChange={qty => patch({ qty })} />}
  </div>;
}
// Số lượng sản phẩm, kèm giờ và hệ số tính ngay. Số nguyên từ 1 đến 1000.
export function QtyField({ value, item, inp, onChange, label = "Số lượng" }) {
  const p = item && taskPreview({ catalog_code: item.code, qty: value }, item);
  return <div style={{ fontSize: 12.5, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
    <label>{label}: <input type="number" min={1} max={1000} step={1} value={value ?? 1} onChange={e => onChange(e.target.value)} onBlur={e => onChange(Math.min(1000, Math.max(1, Math.round(Number(e.target.value)) || 1)))} style={{ ...inp, width: 90, display: "inline-block" }} /></label>
    {p && <span style={{ color: "#4338ca" }}>{vnNum(p.hours)} giờ{p.estimated ? " (ước tính)" : ""} · hệ số {vnNum(p.coef)}</span>}
  </div>;
}

function ProposalRow({ p, items, onApprove, onAttach, onDismiss, onOpenTask, inp }) {
  const [name, setName] = useState(p.title), [coef, setCoef] = useState(""), [grp, setGrp] = useState(p.grp || "N2"), [mode, setMode] = useState("");
  const btn = { padding: "6px 10px", border: "1px solid #d1d5db", borderRadius: 6, background: "#fff", fontSize: 12.5, cursor: "pointer" };
  return (
    <div style={{ borderTop: "1px solid #fde68a", padding: "8px 0" }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <b style={{ flex: "1 1 260px", fontSize: 12.5 }}>{p.title}</b>
        <span style={{ fontSize: 11.5, color: "#92400e" }}>{p.count} việc · {deptLabel(p.dept)}{p.grp ? ` · đề nghị nhóm ${p.grp}` : ""}</span>
        <button onClick={() => setMode(mode === "attach" ? "" : "attach")} style={btn}>📎 Gắn sản phẩm có sẵn</button>
        <button onClick={() => setMode(mode === "new" ? "" : "new")} style={btn}>➕ Thêm sản phẩm mới</button>
        {p.est && <span style={{ fontSize: 11.5, color: "#b45309", width: "100%" }}>⏱ {vnNum(p.est.hours)} giờ × độ khó {vnNum(p.est.diff)} = hệ số {vnNum(estCoef(p.est.hours, p.est.diff))}, đang chờ chốt. {p.reason} <button onClick={() => onOpenTask?.(p.ids[0])} style={{ ...btn, padding: "3px 8px" }}>Mở để chốt</button></span>}
        {p.grp && <button onClick={() => onDismiss(p)} style={btn} title="Bỏ đề nghị; việc vẫn chưa được tính điểm cho tới khi gắn sản phẩm">Bỏ đề nghị</button>}
      </div>
      {mode === "attach" && <div style={{ marginTop: 6 }}><CatalogPicker items={items} dept={p.dept} value="" inp={inp} onPick={it => it && onAttach(p, it)} /></div>}
      {mode === "new" && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
        <input value={name} onChange={e => setName(e.target.value)} style={{ ...inp, flex: "1 1 260px" }} />
        <select value={grp} onChange={e => setGrp(e.target.value)} style={{ ...inp, width: 70 }}>{GROUPS.map(g => <option key={g}>{g}</option>)}</select>
        <input type="number" step={0.1} value={coef} onChange={e => setCoef(e.target.value)} style={{ ...inp, width: 110 }} placeholder="Hệ số" title="Hệ số quy đổi (dùng công cụ tính ở trên)" />
        <button disabled={!name.trim() || !(Number(coef) > 0)} onClick={() => onApprove(p, { name: name.trim(), coef: Number(coef), grp })} style={{ padding: "6px 12px", border: "none", borderRadius: 6, background: Number(coef) > 0 ? "#4f46e5" : "#c7d2fe", color: "#fff", fontSize: 12.5, cursor: "pointer" }}>✔ Đưa vào Bảng KPI</button>
      </div>}
    </div>
  );
}

// Tab "Danh mục sản phẩm": xem/tìm danh mục, công cụ tính hệ số quy đổi, thêm/sửa (Admin/Giám đốc).
export default function KpiCatalog({ items, canEdit, onSave, card, inp, proposals = [], onApproveProposal, onAttachProposal, onDismissProposal, onOpenTask, repeated = [] }) {
  const [q, setQ] = useState(""), [dept, setDept] = useState("all"), [form, setForm] = useState(null);
  const [hours, setHours] = useState(""), [sc, setSc] = useState([3, 3, 3, 3, 3]);
  const calc = difficultyCoef(hours, sc);
  const hasHours = (items || []).some(i => "hours" in i); // cột hours chỉ có sau khi chạy SQL 52
  const list = useMemo(() => (items || []).filter(i => (dept === "all" || (dept === "common" ? !i.dept : i.dept === dept)) && (!q || norm(i.code + " " + i.name + " " + i.output).includes(norm(q)))).sort((a, b) => a.code.localeCompare(b.code)), [items, q, dept]);
  const th = { padding: "7px 8px", textAlign: "left" }, td = { padding: "6px 8px", verticalAlign: "top" };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ ...card, padding: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>🧮 Công cụ tính hệ số quy đổi</div>
        <div style={{ fontSize: 11.5, color: "#9ca3af", marginBottom: 8 }}>Tổng điểm = giờ công × hệ số độ khó (TB của 5 tiêu chí chấm 1,0–5,0). Hệ số quy đổi = tổng điểm ÷ {STANDARD_POINT}.</div>
        <label style={{ fontSize: 12.5 }}>Tổng giờ công: <input type="number" min={0} step={0.25} value={hours} onChange={e => setHours(e.target.value)} style={{ width: 80, padding: "5px 6px", border: "1px solid #d1d5db", borderRadius: 6 }} /></label>
        {DIFFICULTY_CRITERIA.map((c, i) => (
          <div key={c} style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, fontSize: 12.5 }}>
            <span style={{ flex: 1 }}>{i + 1}. {c}</span>
            <input type="number" min={1} max={5} step={0.1} value={sc[i]} onChange={e => setSc(s => s.map((v, j) => (j === i ? e.target.value : v)))} style={{ width: 64, padding: "5px 6px", border: "1px solid #d1d5db", borderRadius: 6, textAlign: "right" }} />
          </div>
        ))}
        <div style={{ marginTop: 10, fontSize: 13 }}>
          {calc ? <>Độ khó TB <b>{calc.avg}</b> · Tổng điểm <b>{calc.points}</b> · <b style={{ color: "#4338ca" }}>Hệ số quy đổi {calc.coef}</b></> : <span style={{ color: "#9ca3af" }}>Nhập giờ công &gt; 0 và 5 điểm từ 1 đến 5.</span>}
          {canEdit && calc && <button onClick={() => setForm({ code: "", name: "", output: "", grp: "N3", ...(hasHours ? { hours: Number(hours) } : {}), points: calc.points, coef: calc.coef, dept: "", note: "", active: true })} style={{ marginLeft: 10, padding: "4px 10px", border: "1px solid #c7d2fe", borderRadius: 6, background: "#eef2ff", fontSize: 12, cursor: "pointer" }}>➕ Thêm vào danh mục</button>}
        </div>
      </div>

      {canEdit && proposals.length > 0 && (
        <div style={{ ...card, padding: 16, border: "1px solid #fde68a", background: "#fffbeb" }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>🆕 Việc chưa có sản phẩm trong Bảng KPI — chưa được tính điểm ({proposals.length})</div>
          <div style={{ fontSize: 12, color: "#92400e", marginBottom: 8 }}>Gộp theo tên việc. Gắn vào sản phẩm có sẵn, hoặc thêm sản phẩm mới kèm hệ số; áp dụng cho mọi việc cùng tên trong phòng.</div>
          {proposals.slice(0, 60).map(p => <ProposalRow key={p.key} p={p} items={items} onApprove={onApproveProposal} onAttach={onAttachProposal} onDismiss={onDismissProposal} onOpenTask={onOpenTask} inp={inp} />)}
        </div>
      )}
      {canEdit && repeated.length > 0 && (
        <div style={{ ...card, padding: 16, border: "1px solid #bfdbfe", background: "#eff6ff" }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>🔁 Việc chưa có mã nhưng lặp lại nhiều lần ({repeated.length})</div>
          <div style={{ fontSize: 12, color: "#1e40af", marginBottom: 8 }}>Các việc này đã được tính điểm theo giờ lãnh đạo chốt. Nên lập mã chính thức để những lần sau tính thống nhất; việc đã giao giữ nguyên.</div>
          {repeated.slice(0, 30).map(p => <div key={p.key} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", borderTop: "1px solid #bfdbfe", padding: "6px 0", fontSize: 12.5 }}>
            <b style={{ flex: "1 1 240px" }}>{p.title}</b><span>{p.count} lần · {deptLabel(p.dept)} · {vnNum(p.est.hours)} giờ, độ khó {vnNum(p.est.diff)}</span>
            <button onClick={() => setForm({ code: "", name: p.title, output: "", grp: "N3", ...(hasHours ? { hours: p.est.hours } : {}), points: Math.round(p.est.hours * p.est.diff * 100) / 100, coef: estCoef(p.est.hours, p.est.diff), dept: p.dept, note: "", active: true })} style={{ padding: "4px 10px", border: "1px solid #93c5fd", borderRadius: 6, background: "#fff", fontSize: 12, cursor: "pointer" }}>➕ Lập mã</button>
          </div>)}
        </div>
      )}

      {form && (
        <div style={{ ...card, padding: 16, border: "1px solid #c7d2fe" }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>{items.some(i => i.code === form.code) ? "Sửa sản phẩm" : "Thêm sản phẩm chuẩn"}</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <input placeholder="Mã (vd HCTH-034)" disabled={!!form._edit} title={form._edit ? "Không đổi được mã sản phẩm đã có" : ""} value={form.code} onChange={e => setForm({ ...form, code: e.target.value.trim() })} style={inp} />
            <select value={form.dept || ""} onChange={e => setForm({ ...form, dept: e.target.value })} style={inp}><option value="">Dùng chung</option>{DEPTS.map(d => <option key={d} value={d}>{deptLabel(d)}</option>)}</select>
            <input placeholder="Tên công việc/sản phẩm" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} style={{ ...inp, gridColumn: "1 / 3" }} />
            <input placeholder="Sản phẩm đầu ra" value={form.output || ""} onChange={e => setForm({ ...form, output: e.target.value })} style={inp} />
            <select value={form.grp || "N3"} onChange={e => setForm({ ...form, grp: e.target.value })} style={inp}>{GROUPS.map(g => <option key={g}>{g}</option>)}</select>
            {hasHours && <input type="number" min={0} step={0.25} placeholder="Giờ công" value={form.hours ?? ""} onChange={e => setForm({ ...form, hours: e.target.value })} style={inp} />}
            <input type="number" placeholder="Điểm" value={form.points ?? ""} onChange={e => setForm({ ...form, points: e.target.value })} style={inp} />
            <input type="number" step={0.1} placeholder="Hệ số quy đổi" value={form.coef ?? ""} onChange={e => setForm({ ...form, coef: e.target.value })} style={inp} />
          </div>
          <label style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 10, fontSize: 12.5 }}><input type="checkbox" checked={form.active !== false} onChange={e => setForm({ ...form, active: e.target.checked })} /> Đang dùng (bỏ chọn để ngừng dùng: không còn trong ô chọn khi giao việc; việc đã gắn vẫn giữ hệ số)</label>
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button disabled={!form.code || !form.name || !(Number(form.coef) > 0)} onClick={async () => { const { _edit, ...row } = form; if (!_edit && items.some(i => i.code === row.code) && !await askConfirm(`Mã ${row.code} đã có trong danh mục. Ghi đè sản phẩm đó?`)) return; if (await onSave({ ...row, points: form.points === "" || form.points == null ? null : Number(form.points), coef: Number(form.coef), dept: form.dept || null, ...(hasHours ? { hours: Number(form.hours) > 0 ? Number(form.hours) : null } : {}) })) setForm(null); }} style={{ padding: "8px 14px", border: "none", borderRadius: 8, background: "#4f46e5", color: "#fff", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>💾 Lưu</button>
            <button onClick={() => setForm(null)} style={{ padding: "8px 14px", border: "1px solid #d1d5db", borderRadius: 8, background: "#f9fafb", fontSize: 13, cursor: "pointer" }}>Hủy</button>
          </div>
        </div>
      )}

      <div style={{ ...card, padding: 16 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
          <span style={{ fontSize: 14, fontWeight: 700 }}>📚 Danh mục sản phẩm chuẩn ({list.length}/{(items || []).length})</span>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm mã, tên, sản phẩm…" style={{ ...inp, width: 220 }} />
          <select value={dept} onChange={e => setDept(e.target.value)} style={{ ...inp, width: 160 }}><option value="all">Tất cả</option><option value="common">Dùng chung</option>{DEPTS.map(d => <option key={d} value={d}>{deptLabel(d)}</option>)}</select>
          {canEdit && <button onClick={() => setForm({ code: "", name: "", output: "", grp: "N3", points: "", coef: "", dept: "", note: "", active: true })} style={{ padding: "6px 12px", border: "1px solid #c7d2fe", borderRadius: 6, background: "#eef2ff", fontSize: 12.5, cursor: "pointer" }}>➕ Thêm</button>}
        </div>
        {!(items || []).length && <div style={{ fontSize: 12.5, color: "#9ca3af" }}>Danh mục đang trống — chạy SQL 49 và 49b (supabase/) để nạp danh mục từ tài liệu KPI.</div>}
        <div style={{ overflowX: "auto", maxHeight: 460, overflowY: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead style={{ position: "sticky", top: 0, background: "#f9fafb" }}><tr style={{ color: "#6b7280" }}><th style={th}>Mã</th><th style={th}>Công việc / sản phẩm</th><th style={th}>Nhóm</th>{hasHours && <th style={th}>Giờ</th>}<th style={th}>Điểm</th><th style={th}>Hệ số</th><th style={th}>Phạm vi</th>{canEdit && <th style={th} />}</tr></thead>
            <tbody>{list.map(i => (
              <tr key={i.code} style={{ borderTop: "1px solid #f3f4f6", opacity: i.active === false ? 0.5 : 1 }}>
                <td style={{ ...td, whiteSpace: "nowrap", color: "#6b7280" }}>{i.code}</td>
                <td style={td}>{i.name}{i.active === false && <span style={{ marginLeft: 6, fontSize: 11, background: "#f3f4f6", color: "#374151", padding: "1px 7px", borderRadius: 8 }}>Ngừng dùng</span>}{i.output && <div style={{ fontSize: 11, color: "#9ca3af" }}>→ {i.output}</div>}</td>
                <td style={td}>{i.grp}</td>{hasHours && <td style={td}>{i.hours ?? "—"}</td>}<td style={td}>{i.points}</td><td style={{ ...td, fontWeight: 700, color: "#4338ca" }}>{i.coef}</td>
                <td style={{ ...td, fontSize: 11.5 }}>{i.dept ? deptLabel(i.dept) : "Chung"}</td>
                {canEdit && <td style={td}><button onClick={() => setForm({ ...i, _edit: true })} style={{ border: "none", background: "none", cursor: "pointer" }} title="Sửa">✏️</button><button onClick={async () => { const off = i.active !== false; if (await askConfirm(off ? `Ngừng dùng "${i.name}"?\n\nSản phẩm không còn hiện khi giao việc. Việc đã gắn vẫn giữ hệ số và điểm.` : `Dùng lại "${i.name}"?`)) onSave({ ...i, active: !off }); }} style={{ border: "none", background: "none", cursor: "pointer" }} title={i.active === false ? "Dùng lại" : "Ngừng dùng"}>{i.active === false ? "♻️" : "🚫"}</button></td>}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
