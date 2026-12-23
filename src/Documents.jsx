import { useState, useEffect, useMemo, useRef } from "react";
import { supabase } from "./supabase";
import { readAll } from "./dbTolerant";
import { getPreviewUrl, parseJSON, todayStr, fmtDate, getStatus } from "./helpers";
import { extractFileText } from "./fileText";
import { STATUS } from "./constants";
import { ViDate } from "./components/ViDate";
import { askConfirm } from "./dialog";

const nowStr=()=>new Date().toLocaleString("vi-VN");
// todayStr import từ helpers (đã tính theo giờ địa phương) — không tự tính bằng toISOString() vì bị lệch 1 ngày trước 7h sáng
const TYPES={den:{label:"Văn bản đến",icon:"📥",bg:"#dbeafe",col:"#1d4ed8"},di:{label:"Văn bản đi",icon:"📤",bg:"#dcfce7",col:"#15803d"}};
const isIncoming=d=>d.type==="den"||d.type==="incoming";

export default function Documents({ currentUser, isMobile, inp, showToast, canManage, tasks, users, getTaskTitle, onOpenTask, onCreateTask, uploadFiles, uploadingFiles, projects, onProjectsChanged }){
  const [sumModal,setSumModal]=useState(null); // { doc, fileName, loading, error, result } — tóm tắt rút trích
  const fileInputRef=useRef(null);
  const openSummary=async(d,atts)=>{
    const att=(atts||[]).find(a=>/\.(pdf|docx|txt)$/i.test(a.name||""));
    if(!att){showToast&&showToast("Văn bản không có tệp PDF/Word để tóm tắt","error");return;}
    setSumModal({doc:d,fileName:att.name,loading:true,error:null,result:null});
    try{
      const text=await extractFileText(att);
      const { extractiveSummary }=await import("./summarize");
      const result=extractiveSummary(text);
      setSumModal(m=>m&&m.doc.id===d.id?{...m,loading:false,result}:m);
    }catch(e){setSumModal(m=>m&&m.doc.id===d.id?{...m,loading:false,error:e.message||"Không đọc được nội dung tệp"}:m);}
  };
  const onPickFile=async(e)=>{
    const file=e.target.files&&e.target.files[0]; e.target.value=""; if(!file)return;
    setSumModal({doc:{id:"__upload",doc_number:"Tệp tải lên",title:file.name,doc_date:todayStr,sender:""},fileName:file.name,loading:true,error:null,result:null});
    try{const text=await extractFileText(file);const{ extractiveSummary }=await import("./summarize");const result=extractiveSummary(text);setSumModal(m=>m&&m.doc.id==="__upload"?{...m,loading:false,result}:m);}
    catch(err){setSumModal(m=>m&&m.doc.id==="__upload"?{...m,loading:false,error:err.message||"Không đọc được nội dung tệp"}:m);}
  };
  const [assignModal,setAssignModal]=useState(null); // { doc, atts } — gán văn bản vào bước nhiệm vụ ngân sách
  const [assignProjId,setAssignProjId]=useState("");
  const [assignStepIdx,setAssignStepIdx]=useState("");
  const [assigning,setAssigning]=useState(false);
  const openAssign=(d,atts)=>{setAssignModal({doc:d,atts});setAssignProjId("");setAssignStepIdx("");};
  const confirmAssign=async()=>{
    const p=(projects||[]).find(x=>x.id===assignProjId);
    if(!p||assignStepIdx===""){showToast&&showToast("Vui lòng chọn dự án và bước","error");return;}
    setAssigning(true);
    const idx=Number(assignStepIdx);
    // Lấy bản mới nhất: danh sách dự án trên máy có thể đã cũ, ghi đè sẽ mất phần người khác vừa cập nhật
    const{data:pr,error:e0}=await supabase.from("projects").select("steps").eq("id",p.id);
    const steps=parseJSON(pr?.[0]?.steps,[]);const picked=parseJSON(p.steps,[])[idx];
    if(e0||!steps[idx]||steps[idx].content!==picked?.content){setAssigning(false);showToast&&showToast(e0?"Lỗi: "+(e0.message||""):"Các bước của dự án vừa thay đổi — đóng hộp này, bấm Làm mới rồi gán lại","error");return;}
    const cur=steps[idx].attachments||[];const seen=new Set(cur.map(f=>f.url));
    const merged=[...cur];for(const f of assignModal.atts){if(!seen.has(f.url)){merged.push({name:f.name,url:f.url,from_doc:assignModal.doc.doc_number});seen.add(f.url);}}
    const ns=steps.map((s,i)=>i===idx?{...s,attachments:merged}:s);
    const{error}=await supabase.from("projects").update({steps:JSON.stringify(ns)}).eq("id",p.id);
    if(error){setAssigning(false);showToast&&showToast("Lỗi: "+(error.message||""),"error");return;}
    // Ghi nhận liên kết lên chính văn bản để hiển thị "Đã gán ngân sách" (bỏ trùng theo dự án + bước)
    const curLinks=parseJSON(assignModal.doc.budget_links,[]);
    const entry={project_id:p.id,project_name:p.name,step_id:steps[idx].id,step_content:steps[idx].content};
    const nl=curLinks.some(x=>x.project_id===entry.project_id&&x.step_id===entry.step_id)?curLinks:[...curLinks,entry];
    await supabase.from("documents").update({budget_links:JSON.stringify(nl)}).eq("id",assignModal.doc.id);
    setItems(prev=>prev.map(x=>x.id===assignModal.doc.id?{...x,budget_links:JSON.stringify(nl)}:x));
    setAssigning(false);
    showToast&&showToast(`Đã gán ${assignModal.atts.length} tệp vào bước "${steps[idx].content}" của dự án "${p.name}"`);
    setAssignModal(null);onProjectsChanged&&onProjectsChanged();
  };
  const [items,setItems]=useState([]);
  const [loading,setLoading]=useState(true);
  const [showForm,setShowForm]=useState(false);
  const [form,setForm]=useState(null);
  const [filterType,setFilterType]=useState("all");
  const [search,setSearch]=useState("");
  const [saving,setSaving]=useState(false);
  const [selectMode,setSelectMode]=useState(false);
  const [selected,setSelected]=useState(()=>new Set());
  const [forwardModal,setForwardModal]=useState(null); // {doc, to_id, note}

  // Giám đốc (is_top_director) + Admin xem toàn bộ văn bản đến; còn lại chỉ thấy văn bản do chính mình
  // tạo hoặc đã được chuyển tới mình (nằm trong lịch sử "forwards") — đúng luồng chuyển văn bản nội bộ.
  const isTop = currentUser?.role==="admin" || currentUser?.is_top_director===true;
  const canForwardRole = isTop || currentUser?.role==="director"; // GĐ + PGĐ được chuyển tiếp; TP/PTP chỉ được giao việc
  const canSeeIncoming = d => { if (!isIncoming(d)) return true; if (isTop) return true; if (d.created_by===currentUser?.full_name) return true; return parseJSON(d.forwards,[]).some(f=>f.to_id===currentUser?.id); };
  // Sửa/Xóa văn bản (kể cả văn bản đến): giữ nguyên như trước — ai canManage cũng xóa được (kể cả
  // TP/PTP), để dọn bớt văn bản đã giao xong nhiệm vụ, tránh chiếm dung lượng. Chỉ riêng "Chuyển" mới
  // giới hạn theo canForwardRole (GĐ/PGĐ) — TP/PTP không chuyển tiếp được, chỉ tạo nhiệm vụ.
  const canManageDoc = () => true;
  // Người nhận hợp lệ khi chuyển tiếp: GĐ chuyển được cho PGĐ (director khác) + TP/PTP mọi phòng;
  // PGĐ chỉ chuyển được cho TP/PTP (không chuyển ngang cho PGĐ khác, không chuyển ngược lên GĐ).
  const forwardTargets = useMemo(()=>{
    if (!canForwardRole || !users) return [];
    if (isTop) return users.filter(u=>u.id!==currentUser.id && ["director","manager","deputy_manager","manager_hcth"].includes(u.role));
    return users.filter(u=>["manager","deputy_manager","manager_hcth"].includes(u.role));
  },[users,currentUser,isTop,canForwardRole]);

  // Đánh dấu "đã xem" cho bước chuyển gần nhất tới ĐÚNG mình — tự động khi mở danh sách,
  // giống cách task đánh dấu viewed_at khi mở modal (không cần bấm gì thêm).
  const markForwardViewed=async(data)=>{
    const toPatch=[];
    for(const d of data){
      if(!isIncoming(d))continue;
      const chain=parseJSON(d.forwards,[]);
      if(!chain.length)continue;
      const last=chain[chain.length-1];
      if(last.to_id===currentUser?.id&&!last.viewed_at){
        last.viewed_at=nowStr();
        toPatch.push({id:d.id,forwards:JSON.stringify(chain)});
      }
    }
    if(!toPatch.length)return data;
    await Promise.all(toPatch.map(p=>supabase.from("documents").update({forwards:p.forwards}).eq("id",p.id)));
    const patchMap=Object.fromEntries(toPatch.map(p=>[p.id,p.forwards]));
    return data.map(d=>patchMap[d.id]?{...d,forwards:patchMap[d.id]}:d);
  };

  useEffect(()=>{(async()=>{setLoading(true);try{const{data,error}=await readAll(s=>supabase.from("documents").select(s).order("doc_date",{ascending:false}).order("id"),"*");if(error)showToast&&showToast("Lỗi tải văn bản: "+(error.message||""),"error");const visible=(data||[]).filter(canSeeIncoming);const marked=await markForwardViewed(visible);setItems(marked);}catch{}setLoading(false);})();},[]);

  const openForward=d=>setForwardModal({doc:d,to_id:"",note:""});
  const submitForward=async()=>{
    const {doc,to_id,note}=forwardModal;
    const target=(users||[]).find(u=>u.id===to_id);
    if(!target){showToast&&showToast("Chọn người nhận","error");return;}
    const chain=[...parseJSON(doc.forwards,[]),{to_id:target.id,to_name:target.full_name,to_role:target.role,by_id:currentUser.id,by_name:currentUser.full_name,at:nowStr(),note:note.trim(),viewed_at:null}];
    const{error}=await supabase.from("documents").update({forwards:JSON.stringify(chain)}).eq("id",doc.id);
    if(error){showToast&&showToast("Lỗi: "+(error.message||""),"error");return;}
    setItems(p=>p.map(x=>x.id===doc.id?{...x,forwards:JSON.stringify(chain)}:x));
    showToast&&showToast(`Đã chuyển văn bản cho ${target.full_name}`);
    setForwardModal(null);
  };

  // Thu hồi bước chuyển GẦN NHẤT (gỡ khỏi lịch sử) — chỉ người vừa chuyển hoặc Giám đốc/Admin mới thu hồi được.
  // Sau khi thu hồi, người nhận không còn thấy văn bản nữa; văn bản quay về người chuyển (hoặc hộp thư chung của GĐ).
  const canRecall=d=>{ if(!isIncoming(d))return false; const chain=parseJSON(d.forwards,[]); if(!chain.length)return false; const last=chain[chain.length-1]; return last.by_id===currentUser?.id||isTop; };
  const recallForward=async d=>{
    const chain=parseJSON(d.forwards,[]);
    if(!chain.length)return;
    const last=chain[chain.length-1];
    if(last.by_id!==currentUser?.id&&!isTop){showToast&&showToast("Chỉ người đã chuyển (hoặc Giám đốc) mới thu hồi được","error");return;}
    if(!await askConfirm(`Thu hồi văn bản đã chuyển cho ${last.to_name}? Người nhận sẽ không còn thấy văn bản này.`))return;
    const newChain=chain.slice(0,-1);
    const{error}=await supabase.from("documents").update({forwards:JSON.stringify(newChain)}).eq("id",d.id);
    if(error){showToast&&showToast("Lỗi: "+(error.message||""),"error");return;}
    setItems(p=>p.map(x=>x.id===d.id?{...x,forwards:JSON.stringify(newChain)}:x));
    showToast&&showToast(`Đã thu hồi văn bản chuyển cho ${last.to_name}`);
  };

  const openCreate=()=>setForm({id:null,type:"den",doc_number:"",doc_date:todayStr,title:"",sender:"",task_id:"",note:"",attachments:[]});
  // attachments trong DB lưu dạng CHUỖI JSON — phải parse về mảng, nếu không phần hiển thị gọi .map()
  // trên chuỗi sẽ crash, khiến nút "Sửa" như không có tác dụng (modal mở lên rồi lỗi ngay).
  const openEdit=d=>setForm({...d,attachments:parseJSON(d.attachments,[])});

  const save=async()=>{if(!form.doc_number.trim()||!form.title.trim()){showToast&&showToast("Nhập số văn bản và trích yếu","error");return;}setSaving(true);
    const row={type:form.type,doc_number:form.doc_number.trim(),doc_date:form.doc_date,title:form.title.trim(),sender:form.sender.trim(),task_id:form.task_id||null,note:form.note,attachments:JSON.stringify(form.attachments||[])};
    if(form.id){const{error}=await supabase.from("documents").update(row).eq("id",form.id);if(!error){setItems(p=>p.map(x=>x.id===form.id?{...x,...row,attachments:row.attachments}:x));showToast&&showToast("Đã cập nhật văn bản");setForm(null);}else showToast&&showToast("Lỗi: "+(error.message||""),"error");}
    else{const doc={id:`doc${Date.now()}`,...row,created:nowStr(),created_by:currentUser.full_name};const{error}=await supabase.from("documents").insert(doc);if(!error){setItems(p=>[doc,...p]);showToast&&showToast("Đã thêm văn bản");setForm(null);}else showToast&&showToast("Lỗi: "+(error.message||""),"error");}
    setSaving(false);};

  const remove=async id=>{if(!await askConfirm("Xóa văn bản này?"))return;const{error}=await supabase.from("documents").delete().eq("id",id);if(error){showToast&&showToast("Chưa xóa được: "+(error.message||""),"error");return;}setItems(p=>p.filter(x=>x.id!==id));};

  const toggleSelect=id=>setSelected(p=>{const n=new Set(p);n.has(id)?n.delete(id):n.add(id);return n;});
  // Chỉ chọn/xóa hàng loạt được các văn bản mình THỰC SỰ có quyền xóa (canManageDoc) — tránh TP/PTP
  // lách qua chế độ chọn nhiều để xóa văn bản đến mà nút Xóa từng dòng đã ẩn với họ.
  const selectableIds=()=>filtered.filter(canManageDoc).map(d=>d.id);
  const toggleSelectAll=()=>setSelected(p=>{const ids=selectableIds();return p.size===ids.length?new Set():new Set(ids);});
  const exitSelectMode=()=>{setSelectMode(false);setSelected(new Set());};
  const removeSelected=async()=>{
    const allowed=new Set(selectableIds());
    const ids=[...selected].filter(id=>allowed.has(id));
    if(ids.length===0)return;
    if(!await askConfirm(`Xóa ${ids.length} văn bản đã chọn?`))return;
    const{error}=await supabase.from("documents").delete().in("id",ids);
    if(error){showToast&&showToast("Lỗi: "+(error.message||""),"error");return;}
    setItems(p=>p.filter(x=>!ids.includes(x.id)));
    showToast&&showToast(`Đã xóa ${ids.length} văn bản`);
    exitSelectMode();
  };

  const filtered=useMemo(()=>items.filter(d=>{if(filterType==="den"&&!isIncoming(d))return false;if(filterType==="di"&&isIncoming(d))return false;if(search){const q=search.toLowerCase();if(!d.doc_number.toLowerCase().includes(q)&&!d.title.toLowerCase().includes(q)&&!(d.sender||"").toLowerCase().includes(q))return false;}return true;}),[items,filterType,search]);
  const counts=useMemo(()=>({den:items.filter(isIncoming).length,di:items.filter(d=>!isIncoming(d)).length}),[items]);
  // Dashboard trạng thái văn bản đến: xem theo bước chuyển GẦN NHẤT (ai đang giữ văn bản để xử lý) —
  // đã giao việc = đã có task_id liên kết, bất kể đã chuyển tới ai.
  // Chỉ tính "đã giao việc" khi nhiệm vụ liên kết CÒN TỒN TẠI (chưa bị xóa) — nhiệm vụ đã xóa coi như chưa giao.
  const activeTaskIds=useMemo(()=>new Set((tasks||[]).filter(t=>!t.deleted).map(t=>t.id)),[tasks]);
  const docStats=useMemo(()=>{
    const incoming=items.filter(isIncoming);
    let unviewed=0,hasTask=0;
    for(const d of incoming){
      const chain=parseJSON(d.forwards,[]);
      const last=chain[chain.length-1];
      if(last&&!last.viewed_at)unviewed++;
      if(d.task_id&&activeTaskIds.has(d.task_id))hasTask++;
    }
    return{total:incoming.length,unviewed,viewed:incoming.length-unviewed,hasTask,noTask:incoming.length-hasTask};
  },[items,activeTaskIds]);

  return(<div style={{display:"flex",flexDirection:"column",gap:14}}>
    <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr 1fr":"repeat(3,1fr)",gap:10}}>
      <div onClick={()=>setFilterType("all")} style={{background:filterType==="all"?"#e0e7ff":"#fff",borderRadius:10,border:"1.5px solid "+(filterType==="all"?"#6366f1":"#e5e7eb"),padding:14,cursor:"pointer"}}><div style={{fontSize:11,color:"#6b7280"}}>📁 Tất cả</div><div style={{fontSize:22,fontWeight:700,color:"#4f46e5"}}>{items.length}</div></div>
      <div onClick={()=>setFilterType("den")} style={{background:filterType==="den"?"#bfdbfe":"#eff6ff",borderRadius:10,border:"1.5px solid "+(filterType==="den"?"#1d4ed8":"#bfdbfe"),padding:14,cursor:"pointer"}}><div style={{fontSize:11,color:"#1d4ed8"}}>📥 Văn bản đến</div><div style={{fontSize:22,fontWeight:700,color:"#1d4ed8"}}>{counts.den}</div></div>
      <div onClick={()=>setFilterType("di")} style={{background:filterType==="di"?"#bbf7d0":"#f0fdf4",borderRadius:10,border:"1.5px solid "+(filterType==="di"?"#16a34a":"#bbf7d0"),padding:14,cursor:"pointer"}}><div style={{fontSize:11,color:"#15803d"}}>📤 Văn bản đi</div><div style={{fontSize:22,fontWeight:700,color:"#15803d"}}>{counts.di}</div></div>
    </div>
    {docStats.total>0&&<div style={{display:"grid",gridTemplateColumns:isMobile?"1fr 1fr":"repeat(4,1fr)",gap:10}}>
      <div style={{background:"#fff",borderRadius:10,border:"1px solid #e5e7eb",padding:"10px 14px"}}><div style={{fontSize:11,color:"#b91c1c"}}>🔴 Chưa xem</div><div style={{fontSize:20,fontWeight:700,color:"#b91c1c"}}>{docStats.unviewed}</div></div>
      <div style={{background:"#fff",borderRadius:10,border:"1px solid #e5e7eb",padding:"10px 14px"}}><div style={{fontSize:11,color:"#15803d"}}>👁️ Đã xem</div><div style={{fontSize:20,fontWeight:700,color:"#15803d"}}>{docStats.viewed}</div></div>
      <div style={{background:"#fff",borderRadius:10,border:"1px solid #e5e7eb",padding:"10px 14px"}}><div style={{fontSize:11,color:"#92400e"}}>⏳ Chưa giao việc</div><div style={{fontSize:20,fontWeight:700,color:"#92400e"}}>{docStats.noTask}</div></div>
      <div style={{background:"#fff",borderRadius:10,border:"1px solid #e5e7eb",padding:"10px 14px"}}><div style={{fontSize:11,color:"#1d4ed8"}}>📋 Đã giao việc</div><div style={{fontSize:20,fontWeight:700,color:"#1d4ed8"}}>{docStats.hasTask}</div></div>
    </div>}
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
      <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="🔍 Tìm theo số văn bản, trích yếu, nơi gửi..." style={{...inp,flex:1,minWidth:160}}/>
      {canManage&&!selectMode&&<button onClick={()=>setSelectMode(true)} style={{background:"#f9fafb",color:"#374151",border:"1px solid #d1d5db",borderRadius:8,padding:"8px 16px",fontSize:13,cursor:"pointer",fontWeight:500}}>☑️ Chọn</button>}
      <button onClick={()=>fileInputRef.current&&fileInputRef.current.click()} title="Chọn tệp PDF/Word từ máy để tóm tắt nhanh (không lưu vào hệ thống)" style={{background:"#eef2ff",color:"#4338ca",border:"1px solid #a5b4fc",borderRadius:8,padding:"8px 16px",fontSize:13,cursor:"pointer",fontWeight:500}}>📝 Tóm tắt tệp</button>
      <input ref={fileInputRef} type="file" accept=".pdf,.docx,.txt" style={{display:"none"}} onChange={onPickFile}/>
      {canManage&&<button onClick={openCreate} style={{background:"#4f46e5",color:"#fff",border:"none",borderRadius:8,padding:"8px 16px",fontSize:13,cursor:"pointer",fontWeight:500}}>+ Thêm văn bản</button>}
    </div>
    {selectMode&&<div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",background:"#eef2ff",border:"1px solid #c7d2fe",borderRadius:8,padding:"8px 12px"}}>
      <label style={{display:"flex",alignItems:"center",gap:6,fontSize:13,cursor:"pointer"}}><input type="checkbox" checked={selectableIds().length>0&&selected.size===selectableIds().length} onChange={toggleSelectAll}/>Chọn tất cả ({selectableIds().length})</label>
      <span style={{fontSize:13,color:"#4338ca",fontWeight:500}}>Đã chọn: {selected.size}</span>
      <button onClick={removeSelected} disabled={selected.size===0} style={{marginLeft:"auto",background:selected.size===0?"#f3f4f6":"#fee2e2",color:selected.size===0?"#9ca3af":"#dc2626",border:"1px solid "+(selected.size===0?"#e5e7eb":"#fca5a5"),borderRadius:8,padding:"6px 14px",fontSize:13,cursor:selected.size===0?"default":"pointer",fontWeight:500}}>🗑️ Xóa đã chọn</button>
      <button onClick={exitSelectMode} style={{background:"#fff",border:"1px solid #d1d5db",borderRadius:8,padding:"6px 14px",fontSize:13,cursor:"pointer"}}>Hủy</button>
    </div>}
    {loading?<div style={{padding:40,textAlign:"center",color:"#9ca3af"}}>Đang tải…</div>:filtered.length===0?<div style={{background:"#fff",borderRadius:10,border:"1px solid #e5e7eb",padding:40,textAlign:"center",color:"#9ca3af"}}><div style={{fontSize:40,marginBottom:8}}>📁</div><div style={{fontSize:14}}>Chưa có văn bản nào</div></div>:
    <div style={{display:"flex",flexDirection:"column",gap:8}}>
      {filtered.map(d=>{const T=isIncoming(d)?TYPES.den:TYPES.di;const linkedTask=d.task_id?(tasks||[]).find(t=>t.id===d.task_id&&!t.deleted):null;const atts=d.attachments?(typeof d.attachments==="string"?JSON.parse(d.attachments||"[]"):d.attachments):[];return(
        <div key={d.id} style={{background:"#fff",borderRadius:10,border:"1px solid "+(selectMode&&selected.has(d.id)?"#6366f1":"#e5e7eb"),borderLeft:"4px solid "+T.col,padding:14,display:"flex",gap:10}}>
          {selectMode&&canManageDoc(d)&&<input type="checkbox" checked={selected.has(d.id)} onChange={()=>toggleSelect(d.id)} style={{marginTop:3,flexShrink:0,width:16,height:16,cursor:"pointer"}}/>}
          {selectMode&&!canManageDoc(d)&&<span style={{width:16,flexShrink:0}}/>}
          <div style={{flex:1,minWidth:0}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8,marginBottom:6,flexWrap:"wrap"}}>
            <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap"}}>
              <span style={{fontSize:11,background:T.bg,color:T.col,padding:"2px 8px",borderRadius:8,fontWeight:600}}>{T.icon} {T.label}</span>
              <span style={{fontWeight:700,fontSize:13}}>{d.doc_number}</span>
              <span style={{fontSize:11,color:"#9ca3af"}}>{fmtDate(d.doc_date)}</span>
            </div>
            {canManage&&!selectMode&&<div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
              {isIncoming(d)&&!linkedTask&&onCreateTask&&<button onClick={()=>onCreateTask(d)} style={{padding:"3px 9px",border:"1px solid #93c5fd",borderRadius:6,background:"#eff6ff",cursor:"pointer",fontSize:11,color:"#1d4ed8",fontWeight:500}}>📋 + Tạo nhiệm vụ</button>}
              {atts.some(a=>/\.(pdf|docx|txt)$/i.test(a.name||""))&&<button onClick={()=>openSummary(d,atts)} style={{padding:"3px 9px",border:"1px solid #a5b4fc",borderRadius:6,background:"#eef2ff",cursor:"pointer",fontSize:11,color:"#4338ca",fontWeight:500}}>📝 Tóm tắt</button>}
              {atts.length>0&&projects&&projects.length>0&&<button onClick={()=>openAssign(d,atts)} style={{padding:"3px 9px",border:"1px solid #fcd34d",borderRadius:6,background:"#fffbeb",cursor:"pointer",fontSize:11,color:"#92400e",fontWeight:500}}>💰 Gán ngân sách</button>}
              {isIncoming(d)&&canForwardRole&&forwardTargets.length>0&&<button onClick={()=>openForward(d)} style={{padding:"3px 9px",border:"1px solid #c4b5fd",borderRadius:6,background:"#f5f3ff",cursor:"pointer",fontSize:11,color:"#6d28d9",fontWeight:500}}>↪️ Chuyển</button>}
              {canRecall(d)&&<button onClick={()=>recallForward(d)} style={{padding:"3px 9px",border:"1px solid #fdba74",borderRadius:6,background:"#fff7ed",cursor:"pointer",fontSize:11,color:"#c2410c",fontWeight:500}}>↩️ Thu hồi</button>}
              <button onClick={()=>openEdit(d)} style={{padding:"3px 9px",border:"1px solid #d1d5db",borderRadius:6,background:"#f9fafb",cursor:"pointer",fontSize:11}}>✏️ Sửa</button>
              <button onClick={()=>remove(d.id)} style={{padding:"3px 9px",border:"1px solid #fca5a5",borderRadius:6,background:"#fff0f0",cursor:"pointer",fontSize:11,color:"#dc2626"}}>🗑️</button>
            </div>}
          </div>
          <div style={{fontSize:14,fontWeight:500,marginBottom:4}}>{d.title}</div>
          {isIncoming(d)&&(()=>{const chain=parseJSON(d.forwards,[]);const last=chain[chain.length-1];return(
            <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:4}}>
              {last&&<span style={{fontSize:11,padding:"2px 8px",borderRadius:8,fontWeight:500,background:last.viewed_at?"#dcfce7":"#fee2e2",color:last.viewed_at?"#15803d":"#b91c1c"}}>{last.viewed_at?"👁️ Đã xem":"🔴 Chưa xem"}</span>}
              <span style={{fontSize:11,padding:"2px 8px",borderRadius:8,fontWeight:500,background:linkedTask?"#dbeafe":"#fef9c3",color:linkedTask?"#1d4ed8":"#92400e"}}>{linkedTask?"📋 Đã giao việc":"⏳ Chưa giao việc"}</span>
            </div>);})()}
          {parseJSON(d.budget_links,[]).length>0&&<div style={{marginTop:4,marginBottom:4,display:"flex",flexWrap:"wrap",gap:6,alignItems:"center",fontSize:12,color:"#92400e"}}>💰 Đã gán ngân sách:{parseJSON(d.budget_links,[]).map((b,bi)=><span key={bi} title={b.project_name} style={{background:"#fffbeb",border:"1px solid #fcd34d",padding:"2px 8px",borderRadius:8,fontWeight:500}}>{b.project_name} · Bước {b.step_id}{b.step_content?` — ${b.step_content}`:""}</span>)}</div>}
          {d.sender&&<div style={{fontSize:12,color:"#6b7280",marginBottom:4}}>{isIncoming(d)?"Nơi gửi":"Nơi nhận"}: {d.sender}</div>}
          {d.note&&<div style={{fontSize:12,color:"#475569",fontStyle:"italic",marginBottom:4}}>📝 {d.note}</div>}
          {atts.length>0&&<div style={{display:"flex",flexWrap:"wrap",gap:4,marginTop:6}}>{atts.map((f,fi)=><a key={fi} href={getPreviewUrl(f.url,f.name)} target="_blank" rel="noreferrer" style={{fontSize:11,background:"#eef2ff",color:"#4338ca",padding:"2px 8px",borderRadius:6,textDecoration:"none"}}>📎 {f.name}</a>)}</div>}
          {isIncoming(d)&&parseJSON(d.forwards,[]).length>0&&(()=>{const ch=parseJSON(d.forwards,[]);const dir=ch.filter(f=>f.note&&String(f.note).trim());return(<>
            <div style={{fontSize:11,color:"#6d28d9",marginTop:6}}>↪️ Đã chuyển: {ch.map(f=>`${f.to_name}${f.viewed_at?" (👁️ đã xem)":" (🔴 chưa xem)"}`).join(" → ")}</div>
            {dir.map((f,fi)=><div key={fi} style={{marginTop:4,padding:"6px 10px",background:"#fff7ed",border:"1px solid #fed7aa",borderRadius:8,fontSize:12,color:"#9a3412"}}>📌 Ý kiến chỉ đạo{f.by_name?` — ${f.by_name}`:""}{f.at?` (${f.at})`:""}: <b>{f.note}</b></div>)}
          </>);})()}
          {linkedTask&&(()=>{const st=STATUS[getStatus(linkedTask)];return(
          <div onClick={()=>onOpenTask&&onOpenTask(linkedTask)} style={{marginTop:8,padding:"6px 10px",background:"#f8fafc",borderRadius:8,fontSize:12,cursor:"pointer",display:"flex",alignItems:"center",gap:6,flexWrap:"wrap",color:"#4338ca"}}>🔗 Liên kết nhiệm vụ: <b>{linkedTask.title}</b>{st&&<span style={{background:st.bg,color:st.col,padding:"1px 8px",borderRadius:999,fontSize:11,fontWeight:600,display:"inline-flex",alignItems:"center",gap:4,flexShrink:0}}><span style={{width:6,height:6,borderRadius:"50%",background:st.dot,display:"inline-block"}}/>{st.label}</span>}</div>);})()}
          </div>
        </div>);})}
    </div>}

    {sumModal&&(<div onClick={()=>setSumModal(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.45)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:60,padding:isMobile?"12px 8px":16}}><div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:560,maxHeight:"88vh",display:"flex",flexDirection:"column",boxShadow:"0 12px 40px rgba(0,0,0,0.2)"}}>
      <div style={{padding:"14px 18px",borderBottom:"1px solid #e5e7eb",display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexShrink:0}}><div><div style={{fontWeight:600,fontSize:15}}>📝 Tóm tắt nhanh (rút trích)</div><div style={{fontSize:12,color:"#6b7280",marginTop:2}}>{sumModal.doc.doc_number} · {sumModal.fileName}</div></div><button onClick={()=>setSumModal(null)} style={{background:"none",border:"none",cursor:"pointer",fontSize:20,color:"#9ca3af"}}>✕</button></div>
      <div style={{padding:18,overflowY:"auto",flex:1,minHeight:0,fontSize:13,color:"#374151"}}>
        <div style={{background:"#f8fafc",border:"1px solid #e5e7eb",borderRadius:8,padding:"9px 12px",marginBottom:12}}><div style={{fontWeight:600,color:"#111827"}}>Trích yếu:</div><div>{sumModal.doc.title}</div>{sumModal.doc.sender&&<div style={{color:"#6b7280",marginTop:3,fontSize:12}}>Nơi gửi: {sumModal.doc.sender} · Ngày: {fmtDate(sumModal.doc.doc_date)}</div>}</div>
        {sumModal.loading&&<div style={{textAlign:"center",color:"#6b7280",padding:20}}>⏳ Đang đọc và rút trích nội dung tệp…</div>}
        {sumModal.error&&<div style={{background:"#fef2f2",border:"1px solid #fecaca",borderRadius:8,padding:"10px 12px",color:"#b91c1c"}}>⚠️ {sumModal.error}<div style={{fontSize:11.5,color:"#9a3412",marginTop:6}}>Nếu là PDF scan (ảnh), không có lớp chữ để đọc — chỉ xem được trích yếu ở trên.</div></div>}
        {sumModal.result&&!sumModal.result.ok&&<div style={{color:"#92400e"}}>Không rút được nội dung có ý nghĩa (có thể là ảnh scan hoặc tệp rỗng). Xem trích yếu ở trên.</div>}
        {sumModal.result&&sumModal.result.ok&&(<>
          <div style={{fontWeight:600,color:"#111827",marginBottom:6}}>🔑 Ý chính:</div>
          <ul style={{margin:"0 0 12px",paddingLeft:20,lineHeight:1.6}}>{sumModal.result.summarySentences.map((s,i)=><li key={i} style={{marginBottom:4}}>{s}</li>)}</ul>
          {sumModal.result.deadlines.length>0&&<><div style={{fontWeight:600,color:"#111827",marginBottom:6}}>⏰ Mốc thời gian / hạn:</div><ul style={{margin:"0 0 12px",paddingLeft:20,lineHeight:1.6}}>{sumModal.result.deadlines.map((s,i)=><li key={i} style={{marginBottom:3}}>{s}</li>)}</ul></>}
          {sumModal.result.listItems.length>0&&<><div style={{fontWeight:600,color:"#111827",marginBottom:6}}>📋 Các mục liệt kê:</div><ul style={{margin:"0 0 12px",paddingLeft:20,lineHeight:1.55,fontSize:12.5,color:"#475569"}}>{sumModal.result.listItems.map((s,i)=><li key={i} style={{marginBottom:2}}>{s}</li>)}</ul></>}
          <div style={{fontSize:11,color:"#9ca3af",fontStyle:"italic",marginTop:8}}>💡 Đây là tóm tắt RÚT TRÍCH (lấy nguyên câu quan trọng, không diễn giải lại) — dùng để nắm nhanh, hãy đối chiếu văn bản gốc khi cần chính xác.</div>
        </>)}
      </div>
    </div></div>)}

    {assignModal&&(<div onClick={()=>setAssignModal(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.45)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:60,padding:isMobile?"12px 8px":16}}><div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:480,maxHeight:"85vh",overflowY:"auto",boxShadow:"0 12px 40px rgba(0,0,0,0.2)"}}>
      <div style={{padding:"14px 18px",borderBottom:"1px solid #e5e7eb",display:"flex",justifyContent:"space-between",alignItems:"center"}}><span style={{fontWeight:600,fontSize:15}}>💰 Gán văn bản vào nhiệm vụ ngân sách</span><button onClick={()=>setAssignModal(null)} style={{background:"none",border:"none",cursor:"pointer",fontSize:20,color:"#9ca3af"}}>✕</button></div>
      <div style={{padding:18,display:"flex",flexDirection:"column",gap:12}}>
        <div style={{background:"#f8fafc",border:"1px solid #e5e7eb",borderRadius:8,padding:"9px 12px",fontSize:12.5,color:"#374151"}}><b>{assignModal.doc.doc_number}</b> — {assignModal.doc.title}<div style={{color:"#6b7280",marginTop:3}}>📎 {assignModal.atts.length} tệp sẽ được đính vào bước bạn chọn.</div></div>
        <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Dự án ngân sách *</label><select value={assignProjId} onChange={e=>{setAssignProjId(e.target.value);setAssignStepIdx("");}} style={inp}><option value="">— Chọn dự án —</option>{(projects||[]).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        {assignProjId&&(()=>{const p=(projects||[]).find(x=>x.id===assignProjId);const steps=parseJSON(p?.steps,[]);return steps.length?<div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Bước thực hiện *</label><select value={assignStepIdx} onChange={e=>setAssignStepIdx(e.target.value)} style={inp}><option value="">— Chọn bước —</option>{steps.map((s,i)=><option key={i} value={i}>{s.id}. {s.content}</option>)}</select></div>:<div style={{fontSize:12,color:"#b91c1c"}}>Dự án này chưa có bước nào.</div>;})()}
      </div>
      <div style={{padding:"12px 18px",borderTop:"1px solid #e5e7eb",display:"flex",justifyContent:"flex-end",gap:8}}><button onClick={()=>setAssignModal(null)} style={{padding:"7px 16px",border:"1px solid #d1d5db",borderRadius:7,background:"none",cursor:"pointer",fontSize:13}}>Hủy</button><button onClick={confirmAssign} disabled={assigning||!assignProjId||assignStepIdx===""} style={{padding:"7px 16px",background:assigning||!assignProjId||assignStepIdx===""?"#d1d5db":"#d97706",color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontSize:13,fontWeight:600}}>{assigning?"Đang gán…":"💰 Gán vào bước"}</button></div>
    </div></div>)}

    {form&&(<div onClick={()=>setForm(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.45)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:60,padding:isMobile?"12px 8px":16}}><div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:520,maxHeight:"85vh",overflowY:"auto",boxShadow:"0 12px 40px rgba(0,0,0,0.2)"}}>
      <div style={{padding:"14px 18px",borderBottom:"1px solid #e5e7eb",display:"flex",justifyContent:"space-between",alignItems:"center",position:"sticky",top:0,background:"#fff"}}><span style={{fontWeight:600,fontSize:15}}>{form.id?"Sửa văn bản":"Thêm văn bản"}</span><button onClick={()=>setForm(null)} style={{background:"none",border:"none",cursor:"pointer",fontSize:20,color:"#9ca3af"}}>✕</button></div>
      <div style={{padding:18,display:"flex",flexDirection:"column",gap:12}}>
        <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:6}}>Loại văn bản</label><div style={{display:"flex",gap:8}}>{Object.entries(TYPES).map(([k,v])=><button key={k} onClick={()=>setForm(f=>({...f,type:k}))} style={{flex:1,padding:"8px",border:"2px solid "+(form.type===k?v.col:"#e5e7eb"),borderRadius:8,background:form.type===k?v.bg:"#fff",cursor:"pointer",fontSize:12,fontWeight:form.type===k?600:400,color:form.type===k?v.col:"#6b7280"}}>{v.icon} {v.label}</button>)}</div></div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
          <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Số văn bản *</label><input value={form.doc_number} onChange={e=>setForm(f=>({...f,doc_number:e.target.value}))} placeholder="VD: 2522/SKHCN-KHTC" style={inp}/></div>
          <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Ngày văn bản</label><ViDate value={form.doc_date} onChange={e=>setForm(f=>({...f,doc_date:e.target.value}))} style={inp}/></div>
        </div>
        <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Trích yếu *</label><textarea value={form.title} onChange={e=>setForm(f=>({...f,title:e.target.value}))} rows={2} style={{...inp,resize:"vertical"}}/></div>
        <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>{form.type==="den"?"Nơi gửi":"Nơi nhận"}</label><input value={form.sender} onChange={e=>setForm(f=>({...f,sender:e.target.value}))} style={inp}/></div>
        <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>🔗 Liên kết nhiệm vụ (tùy chọn)</label><select value={form.task_id||""} onChange={e=>setForm(f=>({...f,task_id:e.target.value}))} style={inp}><option value="">— Không liên kết —</option>{(tasks||[]).filter(t=>!t.deleted).map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></div>
        <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Ghi chú</label><textarea value={form.note} onChange={e=>setForm(f=>({...f,note:e.target.value}))} rows={2} style={{...inp,resize:"vertical"}}/></div>
        <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>📎 File đính kèm</label>
          <label style={{display:"flex",alignItems:"center",gap:8,padding:"8px 12px",border:"1.5px dashed #d1d5db",borderRadius:8,cursor:"pointer",background:"#f9fafb",fontSize:12,color:"#6b7280"}}><span>🗂️</span><span>{uploadingFiles?"Đang tải file...":"Chọn file…"}</span><input type="file" multiple style={{display:"none"}} disabled={uploadingFiles} onChange={async e=>{const fl=Array.from(e.target.files);if(!fl.length)return;const up=await uploadFiles(fl,form.attachments||[]);setForm(f=>({...f,attachments:up}));e.target.value="";}}/></label>
          {(form.attachments||[]).length>0&&<div style={{display:"flex",flexWrap:"wrap",gap:4,marginTop:6}}>{(form.attachments||[]).map((f,fi)=><span key={fi} style={{fontSize:11,background:"#eef2ff",color:"#4338ca",padding:"2px 8px",borderRadius:6,display:"inline-flex",alignItems:"center",gap:4}}>📎 {f.name}<button onClick={()=>setForm(d=>({...d,attachments:d.attachments.filter((_,i)=>i!==fi)}))} style={{background:"none",border:"none",cursor:"pointer",color:"#9ca3af",fontSize:12,padding:0}}>✕</button></span>)}</div>}
        </div>
      </div>
      <div style={{padding:"0 18px 18px",display:"flex",gap:10,justifyContent:"flex-end"}}><button onClick={()=>setForm(null)} style={{padding:"8px 16px",border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:13}}>Hủy</button><button onClick={save} disabled={saving} style={{padding:"8px 16px",background:"#4f46e5",color:"#fff",border:"none",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:600}}>{saving?"Đang lưu…":"Lưu"}</button></div>
    </div></div>)}

    {forwardModal&&(<div onClick={()=>setForwardModal(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.45)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:60,padding:isMobile?"12px 8px":16}}><div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:420,boxShadow:"0 12px 40px rgba(0,0,0,0.2)"}}>
      <div style={{padding:"14px 18px",borderBottom:"1px solid #e5e7eb",display:"flex",justifyContent:"space-between",alignItems:"center"}}><span style={{fontWeight:600,fontSize:15}}>↪️ Chuyển văn bản</span><button onClick={()=>setForwardModal(null)} style={{background:"none",border:"none",cursor:"pointer",fontSize:20,color:"#9ca3af"}}>✕</button></div>
      <div style={{padding:18,display:"flex",flexDirection:"column",gap:12}}>
        <div style={{fontSize:13,color:"#374151"}}><b>{forwardModal.doc.doc_number}</b> — {forwardModal.doc.title}</div>
        <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Chuyển cho *</label>
          <select value={forwardModal.to_id} onChange={e=>setForwardModal(f=>({...f,to_id:e.target.value}))} style={inp}>
            <option value="">— Chọn người nhận —</option>
            {forwardTargets.map(u=><option key={u.id} value={u.id}>{u.full_name} ({u.role==="director"?"Phó Giám đốc":u.role==="manager_hcth"?"TP.HCTH":u.role==="manager"?"Trưởng phòng":"Phó trưởng phòng"})</option>)}
          </select>
        </div>
        <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Ghi chú chỉ đạo (tùy chọn)</label><textarea value={forwardModal.note} onChange={e=>setForwardModal(f=>({...f,note:e.target.value}))} rows={2} style={{...inp,resize:"vertical"}}/></div>
      </div>
      <div style={{padding:"0 18px 18px",display:"flex",gap:10,justifyContent:"flex-end"}}><button onClick={()=>setForwardModal(null)} style={{padding:"8px 16px",border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:13}}>Hủy</button><button onClick={submitForward} style={{padding:"8px 16px",background:"#6d28d9",color:"#fff",border:"none",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:600}}>Chuyển</button></div>
    </div></div>)}
  </div>);
}
