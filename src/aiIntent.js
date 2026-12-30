import { readToken } from "./session.js";
// ── Ý 3 (Hướng B): DÙNG AI CHỈ ĐỂ HIỂU CÂU HỎI ──────────────────────────────────────────────────
// TẮT mặc định. Chỉ bật khi có VITE_AI_PROXY_URL (địa chỉ 1 proxy máy chủ do cơ quan tự dựng, GIỮ API key
// ở phía máy chủ — KHÔNG bao giờ để key trong mã giao diện). Nếu chưa cấu hình → parseWithAI() trả null,
// trợ lý chạy 100% bằng bộ phân loại nội bộ (chatIntent.js) như cũ, không gọi mạng ra ngoài.
//
// QUYỀN RIÊNG TƯ: chỉ gửi ĐÚNG CÂU CHỮ người dùng gõ (để AI hiểu ý), KHÔNG gửi dữ liệu nhiệm vụ/điểm
// nhân sự. Lưu ý: câu hỏi có thể chứa TÊN nhân viên (VD "điểm của Trương Thanh Tài") — cơ quan cân nhắc
// trước khi bật. Truy vấn dữ liệu thật vẫn chạy TẠI CHỖ trên máy, AI chỉ trả về "ý định + điều kiện".
//
// Proxy phải nhận POST {question} và trả JSON dạng slots giống chatIntent (status/metric/order/subject/...).
// Xem code proxy mẫu: supabase/functions/ai-intent/index.ts

import { sanitizeDraft } from "./aiDraft";
// Địa chỉ proxy AI: ưu tiên biến VITE_AI_PROXY_URL. Nếu chưa đặt thì BẢN CHÍNH THỨC (PROD) tự dùng "/api/ai-intent"
// (hàm máy chủ có sẵn trong dự án, GIỮ API key phía Vercel). Muốn TẮT AI hoàn toàn: đặt VITE_AI_PROXY_URL=off.
const authHeaders = () => { const t = readToken(); return { "Content-Type": "application/json", ...(t && PROXY_URL.startsWith("/") ? { Authorization: "Bearer " + t } : {}) }; }; // máy chủ nội bộ chỉ cho người đã đăng nhập dùng AI
const _envProxy = import.meta.env.VITE_AI_PROXY_URL;
const PROXY_URL = _envProxy === "off" ? "" : (_envProxy || (import.meta.env.PROD ? "/api/ai-intent" : ""));
export const aiEnabled = !!PROXY_URL;

// Chuẩn hoá kết quả AI về đúng khung slots mà bộ chạy truy vấn đang dùng (bỏ field lạ, ép kiểu an toàn).
function normalizeSlots(x) {
  if (!x || typeof x !== "object") return null;
  const oneOf = (v, arr) => (arr.includes(v) ? v : null);
  return {
    status: oneOf(x.status, ["pending_approval", "overdue", "completed", "in_progress"]),
    metric: oneOf(x.metric, ["score", "ontime", "speed", "load", "free"]),
    order: oneOf(x.order, ["asc", "desc"]),
    subject: oneOf(x.subject, ["people", "dept", "org"]),
    late: !!x.late,
    wantList: !!x.wantList,
    countQ: !!x.countQ,
    totalQ: !!x.totalQ,
    avg: !!x.avg,
    compare: !!x.compare,
    guide: !!x.guide,
    create: !!x.create,
    search: !!x.search,
    upcoming: !!x.upcoming,
    superl: !!x.superl,
    hasViec: !!x.hasViec,
    threshold: (x.threshold && (x.threshold.op === ">" || x.threshold.op === "<") && Number.isFinite(+x.threshold.n)) ? { op: x.threshold.op, n: +x.threshold.n } : null,
    kind: typeof x.kind === "string" ? x.kind : null, // AI có thể gợi ý luôn "ý định", nơi gọi có thể dùng hoặc bỏ
  };
}

// Trả về { slots, kind } nếu AI hiểu được; null nếu tắt/lỗi/quá thời gian → nơi gọi tự quay về nội bộ.
// history: vài lượt hội thoại gần nhất [{ role:"user"|"model", text }] để AI hiểu câu nối tiếp
// (VD "viết giúp đi" sau khi đã bàn về đơn xin nghỉ phép).
// opts.freeform = true → buộc AI TRẢ LỜI TỰ DO (soạn/đánh giá văn bản), KHÔNG bóc slots tra cứu.
export async function parseWithAI(question, history, opts) {
  if (!aiEnabled || !question || !question.trim()) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 22000); // đọc & đánh giá báo cáo dài cần lâu hơn
    const hist = Array.isArray(history) ? history.filter(h => h && h.text).slice(-8).map(h => ({ role: h.role === "model" ? "model" : "user", text: String(h.text).slice(0, 2000) })) : [];
    const res = await fetch(PROXY_URL, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ question: question.slice(0, 14000), history: hist, mode: opts && opts.freeform ? "answer" : undefined }), // đủ cho cả bản báo cáo
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    // Câu NGOÀI phạm vi dữ liệu → AI trả về câu trả lời tự do (không phải slots)
    if (data && typeof data.answer === "string" && data.answer.trim()) return { answer: data.answer.trim() };
    const slots = normalizeSlots(data.slots || data);
    if (!slots) return null;
    return { slots, kind: slots.kind };
  } catch {
    return null; // mọi lỗi (mạng/timeout/parse) → im lặng quay về bộ phân loại nội bộ
  }
}

// ── AI hỗ trợ soạn nháp việc & tóm tắt bình luận (dùng chung proxy, chế độ riêng) ──
async function callProxy(payload, timeoutMs = 25000) {
  if (!aiEnabled) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(PROXY_URL, { method: "POST", headers: authHeaders(), body: JSON.stringify(payload), signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

// Soạn nháp việc từ tiêu đề ngắn HOẶC tin chỉ đạo dán vào. Trả { title, description, deadline, prio, subtasks } hoặc null.
// todayStr: YYYY-MM-DD để AI hiểu hạn tương đối ("trước thứ Sáu"). Kết quả được làm sạch/kiểm tra hợp lệ trước khi dùng.
export async function aiTaskDraft(text, todayStr) {
  const t = (text || "").trim();
  if (!t) return null;
  const dow = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"][new Date(todayStr + "T00:00:00").getDay()];
  const data = await callProxy({ mode: "task_draft", question: `Hôm nay: ${todayStr} (${dow})\n\nNội dung:\n${t.slice(0, 6000)}` });
  return sanitizeDraft(data && data.draft, todayStr);
}

// Tóm tắt luồng bình luận (comments: [{user_name, content, created_at}]). Trả chuỗi markdown nhẹ hoặc null.
export async function aiSummarizeComments(taskTitle, comments) {
  const lines = (comments || []).filter(c => c && (c.content || "").trim()).map(c => `[${c.created_at || ""}] ${c.user_name || "?"}: ${String(c.content).trim().slice(0, 600)}`);
  if (lines.length === 0) return null;
  const q = `Nhiệm vụ: ${taskTitle || ""}\n\nBình luận:\n${lines.join("\n")}`.slice(0, 13000);
  const data = await callProxy({ mode: "summarize", question: q });
  return data && typeof data.answer === "string" && data.answer.trim() ? data.answer.trim() : null;
}
