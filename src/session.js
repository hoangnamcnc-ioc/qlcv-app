// Thẻ phiên do máy chủ nội bộ cấp (/api/session). Máy chủ không có chức năng này thì ứng dụng chạy như trước, không cần thẻ.
const KEY = "qlcv_session", FAIL = "qlcv_session_fail"; // FAIL: đăng nhập đúng nhưng máy chủ không cấp được thẻ → vẫn cho dùng, không bắt đăng nhập lặp lại
export const readToken = (now = Date.now()) => {
  try { const s = JSON.parse(sessionStorage.getItem(KEY) || "null"); return s?.token && s.exp * 1000 > now + 30000 ? s.token : null; } catch { return null; }
};
export const clearToken = () => { try { sessionStorage.removeItem(KEY); sessionStorage.removeItem(FAIL); } catch { /* bỏ qua */ } };
const call = async init => {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 6000);
  try { const r = await fetch("/api/session", { ...init, signal: c.signal }); return (r.headers.get("content-type") || "").includes("json") ? { status: r.status, body: await r.json() } : null; }
  catch { return null; } finally { clearTimeout(t); }
};
export const openSession = async (username, password) => {
  clearToken();
  const r = await call({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }) });
  try {
    if (r?.status === 200 && r.body?.token) { sessionStorage.setItem(KEY, JSON.stringify({ token: r.body.token, exp: r.body.exp })); return true; }
    sessionStorage.setItem(FAIL, "1");
  } catch { /* bỏ qua */ }
  return !r || r.status === 404; // không có chức năng phiên: bình thường
};
const failed = () => { try { return sessionStorage.getItem(FAIL) === "1"; } catch { return false; } };
const hadToken = () => { try { return !!sessionStorage.getItem(KEY); } catch { return false; } };
// Máy chủ có cấp thẻ mà trình duyệt không còn thẻ hợp lệ → phải đăng nhập lại
export const sessionExpired = async () => { if (readToken() || failed()) return false; const r = await call({ method: "GET" }); return r?.status === 200 && r.body?.enabled === true; };
// Gắn thẻ vào các lời gọi CSDL (chỉ đường dẫn /rest/ của chính máy chủ dữ liệu)
export const withToken = (baseUrl, realFetch = (...a) => fetch(...a)) => (input, init = {}) => {
  const url = typeof input === "string" ? input : input?.url || String(input);
  const rest = `${String(baseUrl).replace(/\/$/, "")}/rest/`;
  const token = url.startsWith(rest) ? readToken() : null;
  // Thẻ vừa hết hạn: báo lỗi rõ ràng. Nếu cứ gửi không thẻ, CSDL đang khóa ghi sẽ sửa 0 dòng mà không báo gì.
  if (!token && url.startsWith(rest) && !url.includes("/rpc/") && hadToken()) return Promise.resolve(new Response(JSON.stringify({ message: "Phiên làm việc đã hết hạn, hãy đăng nhập lại" }), { status: 401, headers: { "content-type": "application/json" } }));
  if (!token) return realFetch(input, init);
  const headers = new Headers(init.headers); headers.set("Authorization", "Bearer " + token);
  return realFetch(input, { ...init, headers });
};
