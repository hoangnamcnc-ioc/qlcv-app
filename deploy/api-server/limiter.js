// Giới hạn số lần thử mật khẩu, dùng chung cho /api/session và các hàm CSDL có kiểm tra mật khẩu (rpc.js).
// Trừ lượt NGAY khi yêu cầu vào, đúng mật khẩu thì trả lại — gửi dồn nhiều yêu cầu cùng lúc cũng không lách được.
export const clientIp = req => String(req.headers?.["x-forwarded-for"] || req.socket?.remoteAddress || "?").split(",")[0].trim();
export const LOCKED = "Sai quá nhiều lần, thử lại sau 10 phút";
export function createLimiter({ now = () => Date.now(), windowMs = 600000, perUser = 5, perIp = 40 } = {}) {
  const m = new Map();
  const live = k => (m.get(k) || []).filter(x => now() - x < windowMs);
  return {
    // null = đang bị khóa; ngược lại trả hàm gọi khi mật khẩu ĐÚNG (hoặc lỗi không do mật khẩu)
    take(ip, username) {
      const t = now(), ku = `${ip}|${String(username).trim().toLowerCase()}`, ki = ip;
      if (m.size > 5000) for (const k of m.keys()) if (!live(k).length) m.delete(k);
      const u = live(ku), i = live(ki);
      if (u.length >= perUser || i.length >= perIp) return null;
      m.set(ku, [...u, t]); m.set(ki, [...i, t]);
      return ({ reset = false } = {}) => {
        const drop = k => { const a = live(k), n = a.indexOf(t); if (n >= 0) a.splice(n, 1); a.length ? m.set(k, a) : m.delete(k); };
        if (reset) m.delete(ku); else drop(ku);
        drop(ki);
      };
    },
  };
}
