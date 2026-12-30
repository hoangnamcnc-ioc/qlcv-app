// HỆ SỐ QUY ĐỔI KPI — nguồn DUY NHẤT là Bảng KPI đã nhập (kpi_catalog). Phần mềm KHÔNG tự đặt hệ số theo tần suất,
// nhóm N1–N5: việc chưa gắn sản phẩm có hệ số 0 → chưa tính điểm. Ngoại lệ duy nhất: nhiệm vụ chưa có mã mà lãnh đạo đã CHỐT
// giờ và độ khó (taskKpi.js) thì hệ số = giờ × độ khó ÷ 5. Hệ số của việc = hệ số 1 sản phẩm × số lượng.
import { isDailyRecurring } from "./taskNudge.js";
import { qtyOf, estCoef, isEstSettled } from "./taskKpi.js";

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
  const unit = !code && isEstSettled(t) ? estCoef(t.est_hours, t.est_difficulty) : coefOf(code, map, t.catalog_code ? t.weight : null);
  return { ...t, catalog_code: code, unit_coef: unit, weight: Math.round(unit * qtyOf(t) * 100) / 100, is_daily: tpl ? tpl.frequency === "daily" : isDailyRecurring(t) };
};
export const hasCoef = t => Number(t?.weight) > 0;
