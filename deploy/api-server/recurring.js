// Máy chủ TỰ tạo việc định kỳ mỗi ngày, không cần lãnh đạo nào mở phần mềm. Chạy trong qlcv-api, 10 phút xem lại một lần;
// lượt nào đã tạo thì lịch của mẫu đã sang kỳ sau nên không tạo lại. Trình duyệt giữ cách tạo cũ làm dự phòng (cùng mã việc nên không trùng).
import { dueTemplates, planTemplate } from "../../src/recurring.js";

const vnToday = now => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
const json = (v, d) => { try { return JSON.parse(v) ?? d; } catch { return d; } };

export function createRecurring({ base, key, fetchFn = fetch, log = console.log }) {
  const url = base.replace(/\/$/, "") + "/rest/v1/", headers = { apikey: key, Authorization: "Bearer " + key, "content-type": "application/json", prefer: "return=minimal" };
  const get = async q => {
    const out = [];
    for (;;) {
      const r = await fetchFn(`${url}${q}&limit=1000&offset=${out.length}`, { headers });
      if (!r.ok) throw new Error(`${q.split("?")[0]}: HTTP ${r.status}`);
      const pg = await r.json(); out.push(...pg);
      if (pg.length < 1000) return out;
    }
  };
  let running = false;
  return async function run(now = new Date()) {
    if (running) return null;
    running = true;
    try {
      const todayStr = vnToday(now);
      const due = dueTemplates(await get("recurring_templates?select=*&active=is.true&order=id"), todayStr);
      if (!due.length) return { created: 0, skipped: 0, failed: 0 };
      const [cfg, catalog] = await Promise.all([get("app_config?select=key,value&key=in.(holidays,leave_dates)&order=key"), get("kpi_catalog?select=code,coef&order=code")]);
      const conf = k => { const v = json(cfg.find(r => r.key === k)?.value, []); return Array.isArray(v) ? v : []; };
      const at = now.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
      let created = 0, skipped = 0, failed = 0;
      for (const tpl of due) {
        const { task, patch } = planTemplate(tpl, { todayStr, holidays: conf("holidays"), leaves: conf("leave_dates"), catalog, at });
        if (task) {
          const r = await fetchFn(url + "tasks", { method: "POST", headers, body: JSON.stringify(task) });
          if (!r.ok && r.status !== 409) { failed++; log(new Date().toISOString(), "việc định kỳ", tpl.id, r.status, (await r.text()).slice(0, 200)); continue; } // 409 = máy khác vừa tạo
          if (r.ok) created++;
        } else skipped++;
        const u = await fetchFn(`${url}recurring_templates?id=eq.${encodeURIComponent(tpl.id)}`, { method: "PATCH", headers, body: JSON.stringify(patch) });
        if (!u.ok) { failed++; log(new Date().toISOString(), "lịch mẫu định kỳ", tpl.id, u.status); }
      }
      log(new Date().toISOString(), `Việc định kỳ ${todayStr}: tạo ${created}, bỏ qua ${skipped} (ngày nghỉ), lỗi ${failed}`);
      return { created, skipped, failed };
    } finally { running = false; }
  };
}
export function startRecurring(run, { everyMs = 600_000, firstMs = 15_000, log = console.error } = {}) {
  const tick = () => run().catch(e => log(new Date().toISOString(), "việc định kỳ:", String(e?.message || e)));
  setTimeout(tick, firstMs).unref(); setInterval(tick, everyMs).unref();
}
