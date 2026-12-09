// MÁY CHỦ GIẢ LẬP PostgREST (chỉ để thử giao diện nhiều vai trò, KHÔNG dùng dữ liệu thật). Chạy: node e2e/mock-server.mjs [cổng]
// Dữ liệu mẫu tự sinh (tên giả). Tài khoản: gd / pgd / tp_hcth / tp_ktdl / pp_ktdl / tp_nts / nv_hcth / nv_ktdl / nv_nts / admin — mật khẩu chung "Test@1234x".
import http from "node:http";
import crypto from "node:crypto";

const PORT = Number(process.argv[2] || 8787);
const PASS = "Test@1234x";
const hash = p => "h$" + crypto.createHash("sha256").update(p, "utf8").digest("hex");
const today = new Date(); today.setHours(0, 0, 0, 0);
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = n => { const d = new Date(today); d.setDate(d.getDate() + n); return iso(d); };
const nowStr = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`; };

export const db = {};
const T = name => (db[name] ??= []);

// ── Dữ liệu mẫu ──
T("departments").push(
  { code: "BGD", name: "Ban Giám đốc", color: "#ef4444", ord: 0 }, { code: "HCTH", name: "Phòng HCTH", color: "#6366f1", ord: 1 },
  { code: "QL-KTDL", name: "Phòng QL-KTDL", color: "#0ea5e9", ord: 2 }, { code: "HT-NTS", name: "Phòng HT-NTS", color: "#10b981", ord: 3 });
const emp = (id, name, dept, role, extra = {}) => T("employees").push({ id, name, dept, role, left_at: null, no_kpi: false, hr: null, ...extra });
emp("e_gd", "Nguyễn Giám Đốc", "BGD", "Giám đốc"); emp("e_pgd", "Trần Phó Giám Đốc", "BGD", "Phó Giám đốc");
emp("e_tp_hcth", "Lê TP Hành Chính", "HCTH", "TP. HCTH"); emp("e_nv_hcth", "Phạm Văn Hành", "HCTH", "Nhân viên"); emp("e_nv_hcth2", "Hoàng Thị Chính", "HCTH", "Nhân viên");
emp("e_hcth_left", "Vũ Đã Nghỉ", "HCTH", "Nhân viên", { left_at: addDays(-40) });
emp("e_tp_ktdl", "Đỗ TP Dữ Liệu", "QL-KTDL", "Trưởng phòng"); emp("e_pp_ktdl", "Bùi PP Dữ Liệu", "QL-KTDL", "Phó trưởng phòng");
emp("e_nv_ktdl", "Ngô Văn Dữ", "QL-KTDL", "Nhân viên"); emp("e_nv_ktdl2", "Đinh Thị Liệu", "QL-KTDL", "Nhân viên"); emp("e_nv_ktdl3", "Lý Văn Ba", "QL-KTDL", "Nhân viên");
emp("e_tp_nts", "Mai TP Hạ Tầng", "HT-NTS", "Trưởng phòng"); emp("e_nv_nts", "Cao Văn Tầng", "HT-NTS", "Nhân viên"); emp("e_nv_nts2", "Tạ Thị Số", "HT-NTS", "Nhân viên");
const user = (username, employee_id, role, full_name, extra = {}) => T("users").push({ id: "u_" + username, username, password: hash(PASS), full_name, employee_id, role, is_top_director: false, disabled: false, email: username + "@example.test", ...extra });
user("admin", null, "admin", "Quản trị viên"); user("gd", "e_gd", "director", "Nguyễn Giám Đốc", { is_top_director: true }); user("pgd", "e_pgd", "director", "Trần Phó Giám Đốc");
user("tp_hcth", "e_tp_hcth", "manager_hcth", "Lê TP Hành Chính"); user("nv_hcth", "e_nv_hcth", "staff", "Phạm Văn Hành");
user("tp_ktdl", "e_tp_ktdl", "manager", "Đỗ TP Dữ Liệu"); user("pp_ktdl", "e_pp_ktdl", "deputy_manager", "Bùi PP Dữ Liệu"); user("nv_ktdl", "e_nv_ktdl", "staff", "Ngô Văn Dữ");
user("tp_nts", "e_tp_nts", "manager", "Mai TP Hạ Tầng"); user("nv_nts", "e_nv_nts", "staff", "Cao Văn Tầng");
user("nv_yeu", "e_nv_nts2", "staff", "Tạ Thị Số", { password: hash("abc123") }); // mật khẩu yếu → buộc đổi
user("nv_chuamail", "e_nv_ktdl3", "staff", "Lý Văn Ba", { email: null });

[["CH.LD.001", "Chương trình công tác lãnh đạo", "N3", 48, 9.6, null, 30], ["HCTH-001", "Soạn thảo công văn", "N2", 6, 1.2, "HCTH", 3], ["HCTH-002", "Quản lý văn thư lưu trữ", "N1", 1, 0.2, "HCTH", 0.5],
 ["QL-001", "Kiểm tra nhật ký hệ thống camera", "N3", 6.6, 1.3, "QL-KTDL", 3], ["QL-002", "Báo cáo chuyên đề dữ liệu", "N3", 24, 4.8, "QL-KTDL", 12], ["HT-001", "Giám sát trạng thái dịch vụ", "N3", 4, 0.8, "HT-NTS", 2],
 ["HT-002", "Kiểm tra hiệu năng thiết bị mạng", "N3", 4, 0.8, "HT-NTS", 2], ["CH.DX.001", "Việc đột xuất theo chỉ đạo", "N2", 12, 2.4, null, null]]
  .forEach(([code, name, grp, points, coef, dept, hours]) => T("kpi_catalog").push({ code, name, output: "Sản phẩm", grp, points, coef, dept, note: "", active: true, hours }));

let tid = 0;
const task = (o) => { tid++; T("tasks").push({ id: "t" + tid, title: "Việc " + tid, description: "", dept: "QL-KTDL", eid: "e_nv_ktdl", prio: "medium", deadline: addDays(5), completed: false, created: addDays(-10), attachments: "[]", progress: 0, history: "[]", collab_eids: "[]", collab_note: "", template_id: null, rating: null, rating_note: null, rated_by: null, rated_at: null, late_reason: null, late_note: null, deleted: false, created_by_id: "u_tp_ktdl", forwarded_by: null, created_by_name: "Đỗ TP Dữ Liệu", completed_at: null, completion_note: null, suspicious_completion: false, completion_requested: false, requested_by: null, requested_at: null, viewed_at: null, reminder_at: null, weight: 1, catalog_code: null, catalog_group: null, late_excused: false, depends_on: null, checklist: null, create_rejected: false, nudged_at: null, nudged_by: null, ext_proposed: null, rework_count: 0, adhoc: false, self_created: false, pending_create: false, nudge_count: 0, ...o }); return "t" + tid; };
const done = (n, extra = {}) => ({ completed: true, status: "completed", progress: 100, rating: "tot", rated_by: "Đỗ TP Dữ Liệu", rated_at: addDays(-n + 1), completed_at: new Date(Date.now() - n * 864e5).toISOString(), ...extra });
// Tháng trước + tháng này: nhiều trạng thái cho từng phòng
const people = [["e_nv_ktdl", "QL-KTDL", "QL-001"], ["e_nv_ktdl2", "QL-KTDL", "QL-002"], ["e_nv_ktdl3", "QL-KTDL", "QL-001"], ["e_nv_hcth", "HCTH", "HCTH-001"], ["e_nv_hcth2", "HCTH", "HCTH-002"], ["e_nv_nts", "HT-NTS", "HT-001"], ["e_nv_nts2", "HT-NTS", "HT-002"]];
for (const [eid, dept, code] of people) {
  const w = T("kpi_catalog").find(c => c.code === code).coef;
  for (let i = 0; i < 6; i++) task({ eid, dept, catalog_code: code, weight: w, deadline: addDays(-30 - i * 3), created: addDays(-45), ...done(32 + i * 3, i === 5 ? { rating: "xuat_sac" } : {}) });
  for (let i = 0; i < 6; i++) task({ eid, dept, catalog_code: code, weight: w, deadline: addDays(-14 - i * 2), created: addDays(-30), ...done(15 + i * 2) });
  for (let i = 0; i < 3; i++) task({ eid, dept, catalog_code: code, weight: w, deadline: addDays(-6 - i), created: addDays(-20), ...done(7 + i) });
  task({ eid, dept, catalog_code: code, weight: w, deadline: addDays(-3), created: addDays(-15), title: "Việc quá hạn của " + eid }); // quá hạn chưa xong
  task({ eid, dept, catalog_code: code, weight: w, deadline: addDays(6), progress: 40, title: "Việc đang làm của " + eid });
}
task({ eid: "e_nv_ktdl", dept: "QL-KTDL", title: "Chờ duyệt hoàn thành", completion_requested: true, progress: 100, requested_by: "Ngô Văn Dữ", requested_at: nowStr(), deadline: addDays(1) });
task({ eid: "e_nv_ktdl", dept: "QL-KTDL", title: "Việc tự tạo chờ duyệt", self_created: true, pending_create: true, created_by_id: "u_nv_ktdl", created_by_name: "Ngô Văn Dữ", deadline: addDays(8) });
task({ eid: "e_nv_ktdl2", dept: "QL-KTDL", title: "Phối hợp với Dữ", collab_eids: JSON.stringify(["e_nv_ktdl"]), deadline: addDays(4) });
task({ eid: "e_nv_hcth", dept: "HCTH", title: "Việc đã xóa", deleted: true });
task({ eid: "e_tp_ktdl", dept: "QL-KTDL", title: "Việc của trưởng phòng", deadline: addDays(2) });

T("app_config").push({ key: "kpi_ontime", value: "85" });
T("monthly_scores"); T("comments"); T("login_history"); T("projects"); T("documents"); T("support_cases"); T("recurring_templates"); T("other_tasks"); T("feedback"); T("chat_learning");
T("duty_schedule"); T("approval_delegations"); T("kpi_common"); T("chat_messages"); T("chat_channels"); T("attachments");

// ── Bộ lọc kiểu PostgREST (đủ cho ứng dụng) ──
const parseVal = v => v;
const cmp = (a, op, b) => {
  const num = x => (x !== null && x !== "" && !isNaN(Number(x)) ? Number(x) : x);
  switch (op) {
    case "eq": return String(a) === String(b) || (a === null && b === "null");
    case "neq": return String(a) !== String(b);
    case "gt": return num(a) > num(b); case "gte": return num(a) >= num(b); case "lt": return num(a) < num(b); case "lte": return num(a) <= num(b);
    case "like": case "ilike": return new RegExp("^" + String(b).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/%/g, ".*") + "$", op === "ilike" ? "i" : "").test(String(a ?? ""));
    case "is": return b === "null" ? a === null || a === undefined : b === "true" ? a === true : b === "false" ? a === false : false;
    case "in": return b.replace(/^\(|\)$/g, "").split(",").map(s => s.replace(/^"|"$/g, "")).includes(String(a));
    default: return true;
  }
};
const matchFilter = (row, col, expr) => {
  let neg = false, e = expr; if (e.startsWith("not.")) { neg = true; e = e.slice(4); }
  const i = e.indexOf("."); const op = e.slice(0, i), val = e.slice(i + 1);
  const r = cmp(row[col], op, parseVal(val)); return neg ? !r : r;
};
const matchOr = (row, expr) => expr.replace(/^\(|\)$/g, "").split(/,(?![^(]*\))/).some(p => { const [col, ...rest] = p.split("."); return matchFilter(row, col, rest.join(".")); });
const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);
const filterRows = (rows, q) => {
  let out = rows;
  for (const [k, v] of q.entries()) {
    if (RESERVED.has(k)) continue;
    if (k === "or") out = out.filter(r => matchOr(r, v)); else out = out.filter(r => matchFilter(r, k, v));
  }
  return out;
};
const HIDDEN = { users: ["password"], employees: ["hr"] }; // cột bị khóa với anon (như hệ thống thật)

const send = (res, code, body, extra = {}) => { res.writeHead(code, { "content-type": "application/json", ...extra }); res.end(body === undefined ? "" : JSON.stringify(body)); };
const readBody = async req => { const c = []; for await (const x of req) c.push(x); const s = Buffer.concat(c).toString(); return s ? JSON.parse(s) : null; };

// Giống hàm SQL thật: sai mật khẩu hoặc không phải admin/director → lỗi (HTTP 400)
const adminCheck = (user, pass) => { const u = T("users").find(x => x.username === user); if (!u || u.password !== hash(pass)) throw Object.assign(new Error("Sai mật khẩu"), { status: 400 }); if (!["admin", "director"].includes(u.role)) throw Object.assign(new Error("Chỉ Admin/Giám đốc được thực hiện"), { status: 400 }); return u; };
const rpc = {
  login: ({ p_username, p_password }) => { const u = T("users").find(x => x.username === p_username); if (!u || u.disabled || u.password !== hash(p_password)) return []; const e = T("employees").find(x => x.id === u.employee_id); return [{ id: u.id, username: u.username, full_name: u.full_name, role: u.role, employee_id: u.employee_id, is_top_director: !!u.is_top_director, dept: e?.dept }]; },
  change_password: ({ p_username, p_current, p_new }) => { const u = T("users").find(x => x.username === p_username); if (!u || u.password !== hash(p_current)) return false; u.password = hash(p_new); return true; },
  user_has_email: ({ p_user }) => !!T("users").find(x => x.username === p_user)?.email,
  get_my_email: ({ p_user }) => T("users").find(x => x.username === p_user)?.email || null,
  set_my_email: ({ p_user, p_email }) => { const u = T("users").find(x => x.username === p_user); if (u) u.email = p_email; return true; },
  admin_missing_emails: ({ p_admin_user, p_admin_pass }) => { adminCheck(p_admin_user, p_admin_pass); return T("users").filter(u => !u.email).map(u => ({ username: u.username, full_name: u.full_name })); },
  admin_set_account_disabled: ({ p_admin_user, p_admin_pass, p_employee_id, p_disabled }) => { const me = adminCheck(p_admin_user, p_admin_pass); let n = 0; for (const u of T("users")) if (u.employee_id === p_employee_id && u.role !== "admin" && u.id !== me.id) { u.disabled = !!p_disabled; n++; } return n; },
  get_employees_hr: () => T("employees").map(e => ({ id: e.id, hr: e.hr })),
  set_employee_hr: ({ p_id, p_hr }) => { const e = T("employees").find(x => x.id === p_id); if (e) e.hr = p_hr; return true; },
};

const srv = http.createServer(async (req, res) => {
  res.setHeader("access-control-allow-origin", "*"); res.setHeader("access-control-allow-headers", "*"); res.setHeader("access-control-allow-methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS"); res.setHeader("access-control-expose-headers", "content-range");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const u = new URL(req.url, "http://x"); const parts = u.pathname.split("/").filter(Boolean);
  try {
    if (u.pathname === "/__db") return send(res, 200, db);
    if (u.pathname === "/__reset") { process.exit(0); }
    if (parts[0] !== "rest") return send(res, 404, { message: "not found" });
    const body = await readBody(req);
    const prefer = String(req.headers.prefer || ""), wantRep = prefer.includes("return=representation");
    if (parts[2] === "rpc") { const f = rpc[parts[3]]; if (!f) return send(res, 404, { message: "no rpc " + parts[3] }); return send(res, 200, f(body || {})); }
    const name = parts[2]; if (!(name in db)) return send(res, 404, { code: "PGRST205", message: `Could not find the table 'public.${name}'` });
    const rows = db[name];
    const single = String(req.headers.accept || "").includes("vnd.pgrst.object");
    if (req.method === "GET" || req.method === "HEAD") {
      let out = filterRows(rows, u.searchParams);
      const ord = u.searchParams.get("order");
      if (ord) { const specs = ord.split(",").map(s => { const [c, d] = s.split("."); return [c, d === "desc" ? -1 : 1]; }); out = [...out].sort((a, b) => { for (const [c, d] of specs) { if (a[c] == null && b[c] == null) continue; if (a[c] == null) return 1; if (b[c] == null) return -1; if (a[c] < b[c]) return -d; if (a[c] > b[c]) return d; } return 0; }); }
      const total = out.length; const off = Number(u.searchParams.get("offset") || 0), lim = u.searchParams.get("limit"); out = out.slice(off, lim ? off + Number(lim) : undefined);
      const sel = u.searchParams.get("select"); const hide = HIDDEN[name] || [];
      out = out.map(r => { const o = { ...r }; for (const h of hide) delete o[h]; if (sel && sel !== "*") { const cols = sel.split(",").map(s => s.trim()).filter(c => !c.includes("(")); const p = {}; for (const c of cols) if (c in o) p[c] = o[c]; return p; } return o; });
      if (single) return out.length === 1 ? send(res, 200, out[0]) : send(res, 406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" });
      return send(res, 200, out, { "content-range": `${off}-${Math.max(off, off + out.length - 1)}/${total}` });
    }
    const pk = { app_config: "key", departments: "code", kpi_catalog: "code" }[name] || "id";
    if (req.method === "POST") {
      const items = Array.isArray(body) ? body : [body]; const merge = prefer.includes("merge-duplicates"); const outRows = [];
      for (const it of items) {
        const i = rows.findIndex(r => r[pk] === it[pk]);
        if (i >= 0) { if (!merge) return send(res, 409, { code: "23505", message: `duplicate key value violates unique constraint on ${name}` }); rows[i] = { ...rows[i], ...it }; outRows.push(rows[i]); } else { rows.push({ ...it }); outRows.push(rows[rows.length - 1]); }
      }
      return wantRep ? send(res, 201, single ? outRows[0] : outRows) : send(res, 201);
    }
    if (req.method === "PATCH") { const hit = filterRows(rows, u.searchParams); hit.forEach(r => Object.assign(r, body)); return wantRep ? send(res, 200, hit) : send(res, 204); }
    if (req.method === "DELETE") { const hit = new Set(filterRows(rows, u.searchParams)); db[name] = rows.filter(r => !hit.has(r)); return wantRep ? send(res, 200, [...hit]) : send(res, 204); }
    send(res, 405, { message: "method" });
  } catch (e) { send(res, e.status || 500, { message: String(e.message || e) }); }
});
srv.listen(PORT, "127.0.0.1", () => console.log("mock PostgREST on http://127.0.0.1:" + PORT));
