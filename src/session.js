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
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
// Máy chủ nội bộ có 2 địa chỉ (IP trong mạng và IP công khai): dữ liệu lấy đúng theo địa chỉ người dùng đang mở.
// Chỉ áp dụng khi địa chỉ cấu hình là IP; bản dùng tên miền giữ nguyên.
export const pickBase = (configured, loc = globalThis.location) => {
  try { const h = new URL(configured).hostname; return IPV4.test(h) && loc?.protocol === "https:" && loc.hostname !== h ? loc.origin : configured; } catch { return configured; }
};
// Đường dẫn tệp đính kèm lưu trong CSDL theo địa chỉ lúc tải lên → đổi về địa chỉ đang mở
export const localizeFiles = (text, base) => text.replace(/https?:\/\/\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(?=\/storage\/v1\/object\/)/g, String(base).replace(/\/$/, ""));
const localized = async (res, base) => {
  let ip = false; try { ip = IPV4.test(new URL(base).hostname); } catch { /* bỏ qua */ }
  if (!ip || !res?.ok || res.status === 204 || !(res.headers.get("content-type") || "").includes("json")) return res;
  const text = await res.text();
  return new Response(localizeFiles(text, base), { status: res.status, statusText: res.statusText, headers: res.headers });
};
// Gắn thẻ vào các lời gọi CSDL và kho tệp (chỉ của chính máy chủ dữ liệu)
export const withToken = (baseUrl, realFetch = (...a) => fetch(...a)) => (input, init = {}) => {
  const url = typeof input === "string" ? input : input?.url || String(input);
  const root = String(baseUrl).replace(/\/$/, ""), isRest = url.startsWith(root + "/rest/"), mine = isRest || url.startsWith(root + "/storage/");
  const token = mine ? readToken() : null;
  const fix = p => (isRest ? Promise.resolve(p).then(r => localized(r, baseUrl)) : p);
  // Thẻ vừa hết hạn: báo lỗi rõ ràng. Nếu cứ gửi không thẻ, CSDL đang khóa ghi sẽ sửa 0 dòng mà không báo gì.
  if (!token && mine && !url.includes("/rpc/") && hadToken()) return Promise.resolve(new Response(JSON.stringify({ message: "Phiên làm việc đã hết hạn, hãy đăng nhập lại" }), { status: 401, headers: { "content-type": "application/json" } }));
  if (!token) return fix(realFetch(input, init));
  const headers = new Headers(init.headers); headers.set("Authorization", "Bearer " + token);
  return fix(realFetch(input, { ...init, headers }));
};
// Quên mật khẩu (/api/password) — chỉ máy chủ nội bộ có; nơi khác trả trang web nên coi như không hỗ trợ
const pw = async (init, ms = 20000) => {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch("/api/password", { ...init, signal: c.signal }); return (r.headers.get("content-type") || "").includes("json") ? await r.json() : null; }
  catch { return null; } finally { clearTimeout(t); }
};
export const passwordApiReady = async () => (await pw({ method: "GET" }, 6000))?.enabled === true;
export const passwordApi = async body => {
  const t = readToken();
  return (await pw({ method: "POST", headers: { "content-type": "application/json", ...(t ? { Authorization: "Bearer " + t } : {}) }, body: JSON.stringify(body) })) || { ok: false, error: "Chưa kết nối được máy chủ, hãy thử lại" };
};
