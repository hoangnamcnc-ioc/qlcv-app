import { useMemo } from "react";
import { flowsFor } from "./functionFlows.js";

// Trang SƠ ĐỒ CHỨC NĂNG — cùng bố cục với trang bên phần mềm Kế toán HKD
const CSS = `
.fmap{color:#1d2733;font-size:15px;line-height:1.5;max-width:1280px}
.fmap h1{font-size:22px;margin:0 0 8px}
.fmap .muted{color:#6b7785;margin:0 0 14px}
.fmap button{font:inherit;cursor:pointer;text-align:left}
.fmap .flowtabs{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 14px}
.fmap .flowtabs button{padding:5px 11px;border:1px solid #b3dcf5;background:#eef7ff;border-radius:16px;font-size:13.5px;color:#16384a}
.fmap .flowtabs button:hover{background:#d9eefb}
.fmap .flow{background:#f7fbff;border:2px solid #b3dcf5;border-radius:16px;padding:14px 16px 8px;margin-bottom:14px;scroll-margin-top:10px}
.fmap .flow h2{margin:0;font-size:18px;color:#16384a}
.fmap .flow .sub{font-size:13px;color:#2a8fc4;margin:2px 0 10px}
.fmap .steps{list-style:none;margin:0;padding:0}
.fmap .step{display:flex;gap:12px;padding:0 0 12px;position:relative}
.fmap .step:not(:last-child)::before{content:"";position:absolute;left:14px;top:30px;bottom:0;width:2px;background:#b3dcf5}
.fmap .num{flex:0 0 auto;width:28px;height:28px;border-radius:50%;background:#1aa7ec;color:#fff;font-weight:700;font-size:14px;display:inline-flex;align-items:center;justify-content:center;z-index:1}
.fmap .sbody{flex:1 1 auto;min-width:0}
.fmap .sdesc{font-size:13px;color:#667c88;margin:1px 0 6px}
.fmap .stiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}
.fmap .stile{display:flex;align-items:center;gap:9px;background:#fff;border:1px solid #d9e6ee;border-radius:10px;padding:8px 10px;color:inherit;min-width:0}
.fmap .stile:hover{border-color:#6cc0ea;box-shadow:0 4px 10px rgba(20,60,90,.14);transform:translateY(-1px)}
.fmap button:focus-visible{outline:2px solid #1aa7ec;outline-offset:2px}
.fmap .ico{font-size:22px;flex:0 0 auto}
.fmap .stile b{display:block;font-size:13.5px;line-height:1.25}
.fmap .stile small{display:block;font-size:11.5px;color:#667c88;line-height:1.3}
`;

export default function FeatureMap({ rights, roleLabel, onGo }) {
  const flows = useMemo(() => flowsFor(rights), [rights]);
  return (
    <div className="fmap">
      <style>{CSS}</style>
      <h1>Sơ đồ chức năng</h1>
      <p className="muted">Chức năng xếp theo từng quy trình làm việc: làm lần lượt <b>bước 1, bước 2...</b> trong mỗi quy trình. Bấm vào ô để mở chức năng; chỉ hiện những chức năng bạn được phép dùng (vai trò <b>{roleLabel}</b>).</p>
      <div className="flowtabs">
        {flows.map(f => <button key={f.key} onClick={() => document.getElementById("f-" + f.key)?.scrollIntoView({ block: "start" })}>{f.icon} {f.title}</button>)}
      </div>
      {flows.map(f => (
        <section key={f.key} className="flow" id={"f-" + f.key}>
          <h2>{f.icon} {f.title}</h2>
          <div className="sub">{f.sub}</div>
          <ol className="steps">
            {f.steps.map(s => (
              <li key={s.n} className="step">
                <span className="num">{s.n}</span>
                <div className="sbody">
                  <b>Bước {s.n}: {s.title}</b>
                  <div className="sdesc">{s.desc}</div>
                  <div className="stiles">
                    {s.items.map(it => <button key={it.id} className="stile" title={it.desc} onClick={() => onGo(it.go)}><span className="ico">{it.icon}</span><span><b>{it.label}</b><small>{it.desc}</small></span></button>)}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
