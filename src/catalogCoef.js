// HỆ SỐ QUY ĐỔI KPI — nguồn DUY NHẤT là Bảng KPI đã nhập (kpi_catalog). Phần mềm KHÔNG tự đặt hệ số theo tần suất,
// nhóm N1–N5 hay độ khó nữa: việc chưa gắn sản phẩm trong Bảng KPI có hệ số 0 → chưa tính điểm cho tới khi được gắn.
import { isDailyRecurring } from "./taskNudge.js";

export const catalogMap = items => new Map((items || []).map(c => [c.code, c]));
// stored = hệ số đã ghi lúc gắn sản phẩm: chỉ dùng khi mã sản phẩm không còn trong bảng (hoặc bảng chưa tải xong).
export const coefOf = (code, map, stored) => {
  if (!code) return 0;
  const c = Number(map?.get(code)?.coef);
  if (c > 0) return c;
  const s = Number(stored);
  return s > 0 ? s : 0;
};
// Gắn hệ số vào nhiệm vụ. Việc sinh từ mẫu định kỳ mà chưa có sản phẩm thì theo sản phẩm của mẫu.
export const withCoef = (t, map, templates) => {
  const tpl = t.template_id ? templates?.get(t.template_id) : null;
  const code = t.catalog_code || tpl?.catalog_code || null;
  return { ...t, catalog_code: code, weight: coefOf(code, map, t.catalog_code ? t.weight : null), is_daily: tpl ? tpl.frequency === "daily" : isDailyRecurring(t) };
};
export const hasCoef = t => Number(t?.weight) > 0;
