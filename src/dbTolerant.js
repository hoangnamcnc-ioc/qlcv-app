// Ghi dữ liệu có cột MỚI: nếu CSDL chưa có cột đó (chưa chạy file SQL tương ứng) thì bỏ cột và ghi lại, thay vì báo lỗi.
export async function writeTolerant(run, row) {
  let r = { ...row };
  for (;;) {
    const res = await run(r);
    const col = /Could not find the '([^']+)' column/.exec(res?.error?.message || "")?.[1];
    if (!col || !(col in r)) return { ...res, row: r };
    delete r[col];
  }
}
// Các bước (dự án/việc khác) lưu chung một ô JSON: hai người cùng sửa thì người lưu sau xóa mất phần của người trước.
// Gộp 3 chiều theo từng bước: base = bản đang mở, fresh = bản mới nhất trong CSDL, mine = bản sắp lưu. Trả null nếu hai bên cùng sửa một bước.
const J = JSON.stringify, arr = v => { try { const x = typeof v === "string" ? JSON.parse(v || "[]") : v; return Array.isArray(x) ? x : []; } catch { return []; } };
export const mergeSteps = (base, fresh, mine) => {
  const b = arr(base), f = arr(fresh), m = arr(mine);
  if (J(b) === J(f)) return m;
  if (b.length !== f.length || b.length !== m.length) return null;
  const out = [];
  for (let i = 0; i < b.length; i++) {
    if (J(m[i]) === J(b[i])) out.push(f[i]);
    else if (J(f[i]) === J(b[i])) out.push(m[i]);
    else return null;
  }
  return out;
};
// Lưu các bước an toàn. Trả { error, conflict, steps } — steps = chuỗi JSON đang nằm trong CSDL.
export async function saveSteps(db, table, row, newSteps) {
  const { data, error: e0 } = await db.from(table).select("steps").eq("id", row.id);
  if (e0) return { error: e0 };
  if (!data?.length) return { error: { message: "mục này đã bị xóa" } };
  const merged = mergeSteps(row.steps, data[0].steps, newSteps);
  if (!merged) return { conflict: true, steps: data[0].steps };
  const steps = JSON.stringify(merged);
  const { error } = await db.from(table).update({ steps }).eq("id", row.id);
  return { error, steps };
}
// Đọc bảng lớn theo trang (máy chủ chỉ trả tối đa 1000 dòng/lần). cols có cột mới chưa tồn tại thì đọc lại bằng fallback.
export async function readAll(make, cols, fallback) {
  const out = [];
  let sel = cols;
  for (let off = 0; ;) {
    const { data, error } = await make(sel).range(off, off + 999);
    if (error) { if (fallback && sel !== fallback) { sel = fallback; continue; } return { data: null, error }; }
    out.push(...(data || []));
    if (!data || data.length < 1000) return { data: out, error: null };
    off += 1000;
  }
}
