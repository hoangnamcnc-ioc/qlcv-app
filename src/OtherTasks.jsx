import { useState, useMemo, useEffect } from "react";
import { supabase } from "./supabase";
import { fmtDate, getPreviewUrl, getFileIcon, nowStr } from "./helpers";
import { isAssignable } from "./constants";
import { ViDate } from "./components/ViDate";
import { StepKpiFields } from "./components/KpiCatalog";
import { askConfirm, askPrompt } from "./dialog";
import { isTop } from "./approvalRules";
import { saveSteps } from "./dbTolerant";
import { rejectedStep, isOwnStepLocked, isStepScored, hasScoredStep, hasOverdueStep, stepStatus } from "./stepTasks";

const DEPT_COLOR = {"HCTH":"#6366f1","QL-KTDL":"#0ea5e9","HT-NTS":"#10b981"};
const today=new Date();today.setHours(0,0,0,0);
const pad0=n=>String(n).padStart(2,"0");
// Tính theo giờ địa phương — toISOString() (UTC) bị lệch lùi 1 ngày trước 7h sáng giờ VN
const todayStr=`${today.getFullYear()}-${pad0(today.getMonth()+1)}-${pad0(today.getDate())}`;
const parseJSON=(v,d=[])=>{try{return JSON.parse(v||JSON.stringify(d));}catch{return d;}};

// ───── Vai trò trong tổ nhiệm vụ ─────
const TEAM_ROLES = {leader:{label:"Tổ trưởng",bg:"#fef3c7",col:"#92400e",icon:"⭐"},deputy:{label:"Tổ phó",bg:"#e0e7ff",col:"#4338ca",icon:"🔹"},member:{label:"Thành viên",bg:"#f1f5f9",col:"#475569",icon:"👤"}};
const ROLE_ORDER=["leader","deputy","member"];

// ───── Trạng thái bước ─────
const STEP_STATUS = {pending:{label:"Chưa làm",bg:"#f1f5f9",col:"#64748b"},doing:{label:"Đang làm",bg:"#dbeafe",col:"#1d4ed8"},pending_approval:{label:"Chờ duyệt",bg:"#fef3c7",col:"#92400e"},done:{label:"Hoàn thành (đã đánh giá)",bg:"#dcfce7",col:"#15803d"},skipped:{label:"Bỏ qua",bg:"#f3f4f6",col:"#9ca3af"}};
const STEP_QUALITY = {1:{label:"Trung bình",bg:"#e0e7ff",col:"#4338ca",star:"★"},2:{label:"Tốt",bg:"#eff6ff",col:"#1d4ed8",star:"★★"},3:{label:"Xuất sắc",bg:"#fef9c3",col:"#92400e",star:"★★★"}};
const isStepOverdue=s=>{if(!s.deadline||s.status==="done"||s.status==="skipped")return false;const d=new Date(s.deadline);d.setHours(0,0,0,0);return d<today;};
const countOverdueSteps=stepsArr=>(stepsArr||[]).filter(isStepOverdue).length;

// ───── Chi tiết nhiệm vụ ─────
function TaskDetail({task,onClose,getEmp,employees,isMobile,onEdit,onDelete,onUpdateSteps,onUpdateTask,uploadFiles,uploadingFiles,inp,currentUser,canManage,onApproveCreate,onRejectCreate,canApproveCreate,catalog,holidays,showToast}){
  const steps=parseJSON(task.steps,[]);
  const team=parseJSON(task.team,[]);
  const locked=!!task.locked; // Nhiệm vụ đã "Kết thúc" — khóa mọi tương tác cho tới khi Khôi phục
  // Bước tuần tự: chỉ được Đang làm / Yêu cầu hoàn thành khi TẤT CẢ bước trước đã Hoàn thành hoặc Bỏ qua
  const prevCleared=idx=>steps.slice(0,idx).every(s=>s.status==="done"||s.status==="skipped");
  const [editStep,setEditStep]=useState(null);
  const [stepDraft,setStepDraft]=useState(null);
  const doneCount=steps.filter(s=>s.status==="done").length;
  const pct=steps.length?Math.round(doneCount/steps.length*100):0;
  const myEid=currentUser?.employee_id;
  const isCreator=task.created_by_id?task.created_by_id===currentUser?.id:task.created_by===currentUser?.full_name;
  const isLeaderOfTask=myEid&&team.some(m=>m.eid===myEid&&(m.role==="leader"||m.role==="deputy"));
  const canEditTask=canManage||isLeaderOfTask;
  const canDeleteTask=isTop(currentUser)||((isCreator||canManage)&&!hasScoredStep(steps,"deadline",today)); // đã có bước vào điểm KPI: chỉ BGĐ xóa
  const canEditStep=(s)=>canEditTask||(myEid&&s.lead_eid===myEid);
  // Tổ trưởng, Tổ phó hoặc quản lý duyệt — nhưng không ai tự duyệt bước mình chủ trì (Ban Giám đốc duyệt được mọi bước)
  const canApprove=s=>canEditTask&&(isTop(currentUser)||!s.lead_eid||s.lead_eid!==myEid);

  const setStepStatus=async(idx,status)=>{const ns=steps.map((s,i)=>i===idx?{...s,status}:s);if(!await onUpdateSteps(task,ns))return;};
  const requestStepDone=async(idx)=>{const ns=steps.map((s,i)=>i===idx?{...s,status:"pending_approval",requested_by:currentUser.full_name,requested_at:new Date().toLocaleDateString("vi-VN")}:s);if(!await onUpdateSteps(task,ns))return;};
  const rejectStep=async(idx)=>{
    const reason=await askPrompt("Trả lại bước này để làm lại?\n\n• Người chủ trì bị trừ điểm chất lượng KPI cho mỗi lần làm lại.\n• Hạn được cộng bù thời gian chờ duyệt.\n\nLý do trả lại (bắt buộc, ít nhất 5 ký tự):","",{okText:"Trả lại"});
    if(reason===null)return;
    if(reason.trim().length<5){showToast&&showToast("Chưa trả lại: cần nêu rõ lý do (ít nhất 5 ký tự)","error");return;}
    await onUpdateSteps(task,steps.map((s,i)=>i===idx?rejectedStep(s,"deadline",{reason:reason.trim(),by:currentUser.full_name,holidays}):s));
  };
  const [approvalPopup,setApprovalPopup]=useState(null); // {idx,quality,note}
  const confirmApproval=async()=>{const{idx,quality,note}=approvalPopup;if(!quality){showToast&&showToast("Vui lòng chọn mức đánh giá","error");return;}if(quality===1&&(note||"").trim().length<10){showToast&&showToast("Chấm Trung bình cần ghi rõ nhận xét (ít nhất 10 ký tự)","error");return;}const ns=steps.map((s,i)=>i===idx?{...s,status:"done",quality,quality_note:note,approved_by:currentUser.full_name,approved_at:new Date().toLocaleDateString("vi-VN")}:s);if(!await onUpdateSteps(task,ns))return;setApprovalPopup(null);};
  const openEditStep=(s,idx)=>{setEditStep(idx);setStepDraft({...s});};
  // Hạn và người chủ trì của bước MÌNH đang chủ trì: người duyệt mới được đổi
  const stepLocked=s=>isOwnStepLocked(s,"deadline",myEid,isTop(currentUser));
  const canRemoveStep=idx=>isTop(currentUser)||!isStepScored(steps,idx,"deadline",today,locked);
  const canSkip=idx=>canApprove(steps[idx])||stepStatus(steps,idx,steps[idx].deadline,today,locked)!=="overdue";
  const saveStep=async()=>{const orig=steps[editStep];const ns=steps.map((s,i)=>i===editStep?(stepLocked(orig)?{...stepDraft,deadline:orig.deadline,lead_eid:orig.lead_eid}:stepDraft):s);if(!await onUpdateSteps(task,ns))return;setEditStep(null);setStepDraft(null);};
  const deleteStep=async idx=>{if(!await askConfirm("Xóa bước này?"))return;const ns=steps.filter((_,i)=>i!==idx).map((s,i)=>({...s,id:i+1}));if(!await onUpdateSteps(task,ns))return;};
  const addStep=async()=>{const ns=[...steps,{id:steps.length+1,content:"Bước mới",deadline:"",lead_eid:"",collab_eids:[],status:"pending",note:""}];if(!await onUpdateSteps(task,ns))return;setEditStep(ns.length-1);setStepDraft(ns[ns.length-1]);};
  const insertStepAfter=async(idx)=>{const newStep={content:"Bước mới",deadline:"",lead_eid:"",collab_eids:[],status:"pending",note:""};const ns=[...steps.slice(0,idx+1),newStep,...steps.slice(idx+1)].map((s,i)=>({...s,id:i+1}));if(!await onUpdateSteps(task,ns))return;setEditStep(idx+1);setStepDraft(ns[idx+1]);};

  const sortedTeam=[...team].sort((a,b)=>ROLE_ORDER.indexOf(a.role)-ROLE_ORDER.indexOf(b.role));
  const teamEmps=team.map(m=>getEmp(m.eid)).filter(Boolean);

  return(<div onClick={onClose} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:60,padding:isMobile?"12px 8px":16}}>
    <div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:760,maxHeight:"85vh",overflowY:"auto",boxShadow:"0 12px 40px rgba(0,0,0,0.2)"}}>
      <div style={{padding:"16px 20px",borderBottom:"1px solid #e5e7eb",display:"flex",justifyContent:"space-between",alignItems:"flex-start",position:"sticky",top:0,background:"#fff",zIndex:2}}>
        <div style={{flex:1}}>
          <div style={{fontWeight:700,fontSize:16,marginBottom:6}}>{task.name}</div>
          <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>{sortedTeam.map((m,i)=>{const e=getEmp(m.eid);if(!e)return null;const r=TEAM_ROLES[m.role];return(<span key={i} style={{fontSize:11,background:r.bg,color:r.col,padding:"2px 8px",borderRadius:8,fontWeight:m.role!=="member"?600:400}}>{r.icon} {e.name}{r.label!=="Thành viên"&&<span style={{opacity:0.7}}> ({r.label})</span>}</span>);})}</div>
        </div>
        <button onClick={onClose} style={{background:"none",border:"none",cursor:"pointer",fontSize:20,color:"#9ca3af",marginLeft:8}}>✕</button>
      </div>
      <div style={{padding:20}}>
        {task.create_rejected&&<div style={{marginBottom:16,padding:"12px 14px",borderRadius:8,background:"#fef2f2",border:"1px solid #fecaca"}}>
          <div style={{fontSize:13,fontWeight:700,color:"#b91c1c",marginBottom:4}}>🚫 Việc tự tạo đã bị TỪ CHỐI — lưu làm bằng chứng</div>
          <div style={{fontSize:12.5,color:"#7f1d1d"}}>Người tự tạo: <b>{task.created_by}</b> · Người từ chối: <b>{task.create_rejected_by||"—"}</b>{task.create_rejected_at?` · ${task.create_rejected_at}`:""}</div>
          {task.create_reject_reason&&<div style={{fontSize:12.5,marginTop:6,fontStyle:"italic",color:"#991b1b",background:"#fee2e2",padding:"6px 10px",borderRadius:6}}>Lý do: "{task.create_reject_reason}"</div>}
        </div>}
        {task.pending_create&&(canApproveCreate?(
          <div style={{marginBottom:16,padding:"12px 14px",borderRadius:8,background:"#f0fdf4",border:"1px solid #bbf7d0"}}>
            <div style={{fontSize:13,fontWeight:600,color:"#15803d",marginBottom:8}}>🆕 {task.created_by} tự tạo nhiệm vụ này — cần bạn duyệt</div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              <button onClick={()=>onApproveCreate&&onApproveCreate(task)} style={{fontSize:13,padding:"8px 16px",border:"none",borderRadius:8,background:"#16a34a",color:"#fff",cursor:"pointer",fontWeight:600}}>✅ Duyệt nhiệm vụ</button>
              <button onClick={async ()=>{const r=await askPrompt("Lý do từ chối (BẮT BUỘC — sẽ được ghi lại làm bằng chứng, tối thiểu 5 ký tự):","");if(r!==null)onRejectCreate&&onRejectCreate(task,r.trim());}} style={{fontSize:13,padding:"8px 16px",border:"1px solid #fca5a5",borderRadius:8,background:"#fff0f0",color:"#dc2626",cursor:"pointer",fontWeight:600}}>❌ Từ chối</button>
            </div>
          </div>
        ):(
          <div style={{marginBottom:16,padding:"10px 14px",borderRadius:8,background:"#fffbeb",border:"1px solid #fde68a",fontSize:12.5,color:"#92400e"}}>⏳ Nhiệm vụ bạn <b>tự tạo</b> đang <b>chờ Trưởng/Phó phòng duyệt</b> — chưa chính thức ghi nhận cho tới khi được duyệt.</div>
        ))}
        {locked&&<div style={{marginBottom:16,padding:"10px 14px",borderRadius:8,background:"#fef9c3",border:"1px solid #fde68a",color:"#92400e",fontSize:13,display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><span>🔒 <b>Nhiệm vụ đã kết thúc</b> — đang khóa, không thao tác được.{canEditTask?" Bấm Khôi phục để mở lại.":""}</span>{canEditTask&&<button onClick={()=>onUpdateTask(task,{locked:false})} style={{padding:"5px 12px",border:"1px solid #16a34a",borderRadius:7,background:"#f0fdf4",color:"#15803d",cursor:"pointer",fontSize:12.5,fontWeight:600}}>🔓 Khôi phục nhiệm vụ</button>}</div>}
        {task.content&&<div style={{fontSize:13,color:"#374151",background:"#f8fafc",padding:"12px 14px",borderRadius:8,marginBottom:16,whiteSpace:"pre-wrap"}}>{task.content}</div>}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
          <div style={{fontWeight:600,fontSize:14}}>📋 Trình tự thực hiện ({doneCount}/{steps.length}){countOverdueSteps(steps)>0&&<span style={{marginLeft:8,fontSize:11,background:"#fee2e2",color:"#b91c1c",padding:"2px 8px",borderRadius:8,fontWeight:600}}>⚠ {countOverdueSteps(steps)} bước trễ hạn</span>}</div>
          {canEditTask&&!locked&&<button onClick={addStep} style={{padding:"5px 12px",border:"1px solid #86efac",borderRadius:7,background:"#f0fdf4",cursor:"pointer",fontSize:12,color:"#15803d"}}>+ Thêm bước</button>}
        </div>
        <div style={{height:6,background:"#e5e7eb",borderRadius:6,overflow:"hidden",marginBottom:16}}><div style={{height:"100%",width:pct+"%",background:pct===100?"#16a34a":"#3b82f6",borderRadius:6}}/></div>
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {steps.length===0&&<div style={{textAlign:"center",color:"#9ca3af",padding:24,fontSize:13}}>Chưa có bước nào. {canEditTask&&"Bấm \"+ Thêm bước\" để bắt đầu."}</div>}
          {steps.map((s,idx)=>(<div key={idx} style={{border:"1px solid "+(isStepOverdue(s)?"#fca5a5":"#e5e7eb"),borderRadius:8,padding:"10px 12px",background:isStepOverdue(s)?"#fff5f5":(s.status==="done"?"#f0fdf4":"#fff")}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8}}>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:15,fontWeight:600,marginBottom:4}}>{idx+1}. {s.content}</div>
                {s.lead_eid&&getEmp(s.lead_eid)&&<div style={{fontSize:13,color:"#1d4ed8",marginTop:3}}>👤 Chủ trì: <b>{getEmp(s.lead_eid)?.name}</b></div>}
                {(s.collab_eids||[]).length>0&&<div style={{fontSize:13,color:"#15803d",marginTop:3}}>🤝 Phối hợp: {(s.collab_eids||[]).map(id=>getEmp(id)?.name).filter(Boolean).join(", ")}</div>}
                {s.deadline&&<div style={{fontSize:13,color:"#6b7280",marginTop:3}}>📅 Hạn hoàn thành: <b>{fmtDate(s.deadline)}</b></div>}
                {s.note&&<div style={{fontSize:13,color:"#475569",marginTop:3,fontStyle:"italic"}}>{s.note}</div>}
                {(s.attachments||[]).length>0&&<div style={{display:"flex",flexWrap:"wrap",gap:4,marginTop:5}}>{(s.attachments||[]).map((f,fi)=><a key={fi} href={getPreviewUrl(f.url,f.name)} target="_blank" rel="noreferrer" style={{fontSize:11,background:"#eef2ff",color:"#4338ca",padding:"2px 8px",borderRadius:6,textDecoration:"none"}}>{getFileIcon(f.name)} {f.name}</a>)}</div>}
                {s.reject_note&&s.status==="doing"&&<div style={{fontSize:12,color:"#991b1b",marginTop:3,background:"#fff5f5",padding:"4px 10px",borderRadius:6}}>↩ {s.rejected_by} trả lại ngày {s.rejected_at}: "{s.reject_note}"</div>}
                {s.status==="pending_approval"&&s.requested_by&&<div style={{fontSize:12,color:"#92400e",marginTop:3,background:"#fffbeb",padding:"4px 10px",borderRadius:6}}>📨 {s.requested_by} đã yêu cầu hoàn thành · {s.requested_at}</div>}
                {s.status==="done"&&s.quality&&<div style={{fontSize:12,color:STEP_QUALITY[s.quality]?.col,marginTop:3,background:STEP_QUALITY[s.quality]?.bg,padding:"4px 10px",borderRadius:6}}>{STEP_QUALITY[s.quality]?.star} {STEP_QUALITY[s.quality]?.label}{s.quality_note&&` — ${s.quality_note}`}<div style={{fontSize:11,opacity:0.75,marginTop:2}}>Duyệt bởi {s.approved_by} · {s.approved_at}</div></div>}
              </div>
              <div style={{display:"flex",flexDirection:"column",gap:4,alignItems:"flex-end",flexShrink:0}}>
                <span style={{fontSize:12,background:STEP_STATUS[s.status]?.bg,color:STEP_STATUS[s.status]?.col,padding:"3px 8px",borderRadius:8,fontWeight:600}}>{STEP_STATUS[s.status]?.label}</span>
                {isStepOverdue(s)&&<span style={{fontSize:12,background:"#fee2e2",color:"#b91c1c",padding:"3px 8px",borderRadius:8,fontWeight:600}}>⚠ Trễ hạn</span>}
              </div>
            </div>
            {!locked&&<div style={{display:"flex",gap:6,marginTop:8,flexWrap:"wrap"}}>
              {/* Chủ trì: chuyển trạng thái thường + yêu cầu hoàn thành. "Đang làm" bị chặn nếu bước trước chưa xong */}
              {canEditStep(s)&&s.status!=="done"&&s.status!=="pending_approval"&&["pending","doing","skipped"].map(k=>{const v=STEP_STATUS[k];const late=k==="skipped"&&!canSkip(idx),blocked=late||(k==="doing"&&!prevCleared(idx));return(<button key={k} disabled={blocked} title={late?"Bước đã quá hạn: người duyệt mới được bỏ qua":blocked?"Cần hoàn thành hoặc bỏ qua các bước trước đã":""} onClick={()=>setStepStatus(idx,k)} style={{padding:"3px 8px",border:"1px solid "+(s.status===k?v.col:"#e5e7eb"),borderRadius:6,background:s.status===k?v.bg:"#fff",color:s.status===k?v.col:"#9ca3af",cursor:blocked?"not-allowed":"pointer",opacity:blocked?0.45:1,fontSize:12.5,fontWeight:s.status===k?600:400}}>{v.label}</button>);})}
              {canEditStep(s)&&(s.status==="pending"||s.status==="doing")&&(prevCleared(idx)?<button onClick={()=>requestStepDone(idx)} style={{padding:"3px 10px",border:"1px solid #fbbf24",borderRadius:6,background:"#fffbeb",color:"#92400e",cursor:"pointer",fontSize:12.5,fontWeight:600}}>📨 Yêu cầu hoàn thành</button>:<span style={{fontSize:11,color:"#9ca3af",alignSelf:"center",background:"#f8fafc",padding:"3px 8px",borderRadius:6}}>🔒 Chờ bước trước hoàn thành</span>)}
              {/* Tổ trưởng/Tổ phó: duyệt hoặc từ chối yêu cầu */}
              {s.status==="pending_approval"&&canApprove(s)&&<>
                <button onClick={()=>setApprovalPopup({idx,quality:0,note:""})} style={{padding:"3px 10px",border:"1px solid #16a34a",borderRadius:6,background:"#f0fdf4",color:"#15803d",cursor:"pointer",fontSize:12.5,fontWeight:600}}>✅ Duyệt & đánh giá</button>
                <button onClick={()=>rejectStep(idx)} style={{padding:"3px 10px",border:"1px solid #fca5a5",borderRadius:6,background:"#fff0f0",color:"#dc2626",cursor:"pointer",fontSize:12.5}}>↩ Trả lại làm lại</button>
              </>}
              {canEditStep(s)&&(s.status!=="done"||canApprove(s))&&<button onClick={()=>openEditStep(s,idx)} style={{padding:"3px 8px",border:"1px solid #d1d5db",borderRadius:6,background:"#f9fafb",cursor:"pointer",fontSize:12.5,marginLeft:"auto"}}>✏️ Sửa</button>}
              {canEditTask&&<button onClick={()=>insertStepAfter(idx)} style={{padding:"3px 8px",border:"1px solid #93c5fd",borderRadius:6,background:"#eff6ff",cursor:"pointer",fontSize:12.5,color:"#1d4ed8"}}>⤵ Chèn dưới</button>}
              {canEditTask&&canRemoveStep(idx)&&<button onClick={()=>deleteStep(idx)} style={{padding:"3px 8px",border:"1px solid #fca5a5",borderRadius:6,background:"#fff0f0",cursor:"pointer",fontSize:11,color:"#dc2626"}}>🗑️</button>}
            </div>}
          </div>))}
        </div>
      </div>
      {(canEditTask||canDeleteTask)&&<div style={{padding:"12px 20px",borderTop:"1px solid #e5e7eb",display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap",position:"sticky",bottom:0,background:"#fff"}}>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          {canEditTask&&!locked&&<button onClick={onEdit} style={{padding:"8px 16px",border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:13}}>✏️ Sửa nhiệm vụ</button>}
          {canEditTask&&(locked
            ?<button onClick={()=>onUpdateTask(task,{locked:false})} style={{padding:"8px 16px",border:"1px solid #16a34a",borderRadius:8,background:"#f0fdf4",color:"#15803d",cursor:"pointer",fontSize:13,fontWeight:600}}>🔓 Khôi phục nhiệm vụ</button>
            :<button onClick={async ()=>{if(!isTop(currentUser)&&hasOverdueStep(steps,"deadline",today)){showToast&&showToast("Còn bước quá hạn: chỉ Ban Giám đốc được kết thúc","error");return;}if(await askConfirm("Kết thúc nhiệm vụ? Toàn bộ sẽ bị khóa cho tới khi Khôi phục."))onUpdateTask(task,{locked:true});}} style={{padding:"8px 16px",border:"1px solid #4f46e5",borderRadius:8,background:"#eef2ff",color:"#4338ca",cursor:"pointer",fontSize:13,fontWeight:600}}>🔒 Kết thúc nhiệm vụ</button>)}
        </div>
        {canDeleteTask&&!locked?<button onClick={onDelete} style={{padding:"8px 16px",border:"1px solid #fca5a5",borderRadius:8,background:"#fff0f0",cursor:"pointer",fontSize:13,color:"#dc2626"}}>🗑️ Xóa nhiệm vụ</button>:<span/>}
      </div>}
    </div>
    {/* ── Popup duyệt & đánh giá bước ── */}
    {approvalPopup&&(<div onClick={()=>setApprovalPopup(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:80,padding:16}}>
      <div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:380,boxShadow:"0 12px 40px rgba(0,0,0,0.2)"}}>
        <div style={{padding:"16px 20px",borderBottom:"1px solid #e5e7eb"}}><div style={{fontWeight:600,fontSize:15}}>✅ Duyệt hoàn thành bước</div><div style={{fontSize:12,color:"#6b7280",marginTop:2}}>{steps[approvalPopup.idx]?.content}</div></div>
        <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:14}}>
          <div>
            <div style={{fontSize:12,color:"#6b7280",marginBottom:8,fontWeight:500}}>Đánh giá chất lượng kết quả</div>
            <div style={{display:"flex",gap:8}}>
              {Object.entries(STEP_QUALITY).map(([k,v])=><button key={k} onClick={()=>setApprovalPopup(p=>({...p,quality:Number(k)}))} style={{flex:1,padding:"10px 6px",border:"2px solid "+(approvalPopup.quality===Number(k)?v.col:"#e5e7eb"),borderRadius:10,background:approvalPopup.quality===Number(k)?v.bg:"#fff",cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",gap:3}}>
                <span style={{fontSize:18,color:v.col}}>{v.star}</span>
                <span style={{fontSize:12,fontWeight:600,color:v.col}}>{v.label}</span>
              </button>)}
            </div>
          </div>
          <div>
            <label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Nhận xét {approvalPopup.quality===1?"(bắt buộc khi chấm Trung bình)":"(không bắt buộc)"}</label>
            <input value={approvalPopup.note} onChange={e=>setApprovalPopup(p=>({...p,note:e.target.value}))} placeholder="VD: Kết quả đầy đủ, đúng yêu cầu..." style={{width:"100%",padding:"8px 10px",border:"1px solid #d1d5db",borderRadius:8,fontSize:13,boxSizing:"border-box"}}/>
          </div>
        </div>
        <div style={{padding:"0 20px 18px",display:"flex",gap:10}}>
          <button onClick={()=>setApprovalPopup(null)} style={{flex:1,padding:"9px",border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:13}}>Hủy</button>
          <button onClick={confirmApproval} style={{flex:2,padding:"9px",background:"#059669",color:"#fff",border:"none",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:600}}>Xác nhận duyệt</button>
        </div>
      </div>
    </div>)}
    {editStep!==null&&stepDraft&&(<div onClick={()=>setEditStep(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:70,padding:"12px 8px",overflowY:"auto"}}>
      <div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:460,maxHeight:"85vh",overflowY:"auto",boxShadow:"0 12px 40px rgba(0,0,0,0.25)"}}>
        <div style={{padding:"14px 18px",borderBottom:"1px solid #e5e7eb",display:"flex",justifyContent:"space-between",alignItems:"center"}}><span style={{fontWeight:600,fontSize:14}}>Sửa bước {editStep+1}</span><button onClick={()=>setEditStep(null)} style={{background:"none",border:"none",cursor:"pointer",fontSize:18,color:"#9ca3af"}}>✕</button></div>
        <div style={{padding:18,display:"flex",flexDirection:"column",gap:10}}>
          <div><label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>Nội dung công việc</label><textarea value={stepDraft.content||""} onChange={e=>setStepDraft(d=>({...d,content:e.target.value}))} rows={2} style={{...inp,resize:"vertical"}}/></div>
          <div><label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>Hạn hoàn thành</label>{stepLocked(steps[editStep])?<div style={{fontSize:13}}><b>{fmtDate(steps[editStep].deadline)}</b><div style={{fontSize:11.5,color:"#92400e",marginTop:2}}>🔒 Bước do bạn chủ trì: người duyệt (Tổ trưởng/Tổ phó khác, lãnh đạo phòng hoặc Ban Giám đốc) mới đổi được hạn và người chủ trì.</div></div>:<ViDate value={stepDraft.deadline||""} onChange={e=>setStepDraft(d=>({...d,deadline:e.target.value}))} style={inp}/>}</div>
          {canApprove(steps[editStep]||stepDraft)&&canApprove(stepDraft)?<StepKpiFields items={catalog} dept={getEmp(stepDraft.lead_eid)?.dept||task.dept} draft={stepDraft} patch={pt=>setStepDraft(d=>({...d,...pt}))} inp={inp}/>:<div style={{fontSize:12,color:"#92400e"}}>📚 Sản phẩm KPI: {stepDraft.catalog_code||"chưa gắn"}{Number(stepDraft.qty)>1?` × ${stepDraft.qty}`:""} (người duyệt bước này mới được gắn/đổi)</div>}
          <div><label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>👤 Người chủ trì</label><select disabled={stepLocked(steps[editStep])} value={stepDraft.lead_eid||""} onChange={e=>setStepDraft(d=>({...d,lead_eid:e.target.value}))} style={inp}><option value="">— Không gán —</option>{teamEmps.map(e=><option key={e.id} value={e.id}>{e.name} ({e.dept})</option>)}</select></div>
          <div><label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>🤝 Người phối hợp (chọn nhiều)</label><div style={{display:"flex",flexWrap:"wrap",gap:6,maxHeight:140,overflowY:"auto",padding:"4px 0"}}>{teamEmps.map(e=>{const sel=(stepDraft.collab_eids||[]).includes(e.id);const isLead=stepDraft.lead_eid===e.id;return(<button key={e.id} disabled={isLead} onClick={()=>{const c=stepDraft.collab_eids||[];const nc=sel?c.filter(x=>x!==e.id):[...c,e.id];setStepDraft(d=>({...d,collab_eids:nc}));}} style={{padding:"4px 10px",border:"1.5px solid "+(sel?"#16a34a":"#e5e7eb"),borderRadius:20,background:sel?"#dcfce7":"#fff",color:sel?"#15803d":"#6b7280",cursor:isLead?"default":"pointer",fontSize:11,fontWeight:sel?600:400,opacity:isLead?0.4:1}}>{sel&&"✓ "}{e.name}{isLead&&" (chủ trì)"}</button>);})}</div></div>
          <div><label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>Ghi chú</label><input value={stepDraft.note||""} onChange={e=>setStepDraft(d=>({...d,note:e.target.value}))} style={inp}/></div>
          {uploadFiles&&<div>
            <label style={{fontSize:11,color:"#6b7280",display:"block",marginBottom:3}}>📎 File đính kèm của bước</label>
            <label style={{display:"flex",alignItems:"center",gap:8,padding:"8px 12px",border:"1.5px dashed #d1d5db",borderRadius:8,cursor:"pointer",background:"#f9fafb",fontSize:13,color:"#6b7280"}}>
              <span>🗂️</span><span>{uploadingFiles?"Đang upload…":"Chọn file (chọn được nhiều file)…"}</span>
              <input type="file" multiple style={{display:"none"}} disabled={uploadingFiles} onChange={async e=>{const files=Array.from(e.target.files);if(!files.length)return;const up=await uploadFiles(files,stepDraft.attachments||[]);setStepDraft(d=>({...d,attachments:up}));e.target.value="";}}/>
            </label>
            {(stepDraft.attachments||[]).length>0&&<div style={{marginTop:8,display:"flex",flexDirection:"column",gap:4}}>{(stepDraft.attachments||[]).map((f,i)=>(<div key={i} style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"6px 10px",background:"#f1f5f9",borderRadius:6,fontSize:12}}><span>{getFileIcon(f.name)} {f.name}</span><button onClick={()=>setStepDraft(d=>({...d,attachments:(d.attachments||[]).filter((_,idx)=>idx!==i)}))} style={{background:"none",border:"none",cursor:"pointer",color:"#dc2626",fontSize:14}}>✕</button></div>))}</div>}
          </div>}
        </div>
        <div style={{padding:"0 18px 18px",display:"flex",gap:10,justifyContent:"flex-end"}}><button onClick={()=>setEditStep(null)} style={{padding:"8px 16px",border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:13}}>Hủy</button><button onClick={saveStep} style={{padding:"8px 16px",background:"#059669",color:"#fff",border:"none",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:600}}>Lưu bước</button></div>
      </div>
    </div>)}
  </div>);
}

// ───── Form tạo/sửa nhiệm vụ ─────
function TaskForm({form,setForm,onClose,onSave,employees,isMobile,inp,saving}){
  const team=parseJSON(form.team,[]);
  const setRole=(eid,role)=>{
    let t=team.filter(m=>m.eid!==eid); // bỏ gán cũ của người này
    if(role==="leader"||role==="deputy")t=t.filter(m=>m.role!==role); // chỉ 1 người giữ vai trò leader/deputy
    if(role)t=[...t,{eid,role}];
    setForm(f=>({...f,team:JSON.stringify(t)}));
  };
  const getRole=eid=>team.find(m=>m.eid===eid)?.role||"";
  const empsByDept=useMemo(()=>{const g={};(employees||[]).filter(isAssignable).forEach(e=>{(g[e.dept]=g[e.dept]||[]).push(e);});return g;},[employees]);

  return(<div onClick={onClose} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.45)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:60,padding:isMobile?"12px 8px":16}}>
    <div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:12,width:"100%",maxWidth:600,maxHeight:"85vh",overflowY:"auto",boxShadow:"0 8px 32px rgba(0,0,0,0.18)"}}>
      <div style={{padding:"14px 18px",borderBottom:"1px solid #e5e7eb",display:"flex",justifyContent:"space-between",alignItems:"center",position:"sticky",top:0,background:"#fff",zIndex:1}}><span style={{fontWeight:600,fontSize:15}}>{form.id?"Chỉnh sửa nhiệm vụ":"Tạo nhiệm vụ khác"}</span><button onClick={onClose} style={{background:"none",border:"none",cursor:"pointer",fontSize:20,color:"#9ca3af"}}>✕</button></div>
      <div style={{padding:18,display:"flex",flexDirection:"column",gap:14}}>
        <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Tên nhiệm vụ *</label><input value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} placeholder="VD: Tổ rà soát quy trình nội bộ" style={inp}/></div>
        <div><label style={{fontSize:12,color:"#6b7280",display:"block",marginBottom:4}}>Nội dung nhiệm vụ</label><textarea value={form.content} onChange={e=>setForm(f=>({...f,content:e.target.value}))} rows={3} style={{...inp,resize:"vertical"}}/></div>
        <div style={{border:"1px solid #e5e7eb",borderRadius:10,overflow:"hidden"}}>
          <div style={{padding:"8px 12px",background:"#f8fafc",borderBottom:"1px solid #e5e7eb",display:"flex",alignItems:"center",gap:6}}><span>👥</span><span style={{fontWeight:500,fontSize:13}}>Thành viên thực hiện</span>{team.length>0&&<span style={{background:"#dcfce7",color:"#15803d",fontSize:11,padding:"1px 8px",borderRadius:10}}>{team.length}</span>}</div>
          <div style={{padding:12,maxHeight:320,overflowY:"auto"}}>
            {Object.entries(empsByDept).map(([dept,emps])=>(<div key={dept} style={{marginBottom:10}}>
              <div style={{fontSize:11,fontWeight:600,color:DEPT_COLOR[dept]||"#6b7280",marginBottom:6}}>{dept}</div>
              <div style={{display:"flex",flexDirection:"column",gap:4}}>
                {emps.map(e=>{const r=getRole(e.id);return(
                  <div key={e.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,padding:"5px 8px",background:r?"#f8fafc":"transparent",borderRadius:6}}>
                    <span style={{fontSize:13,flex:1,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{e.name}</span>
                    <div style={{display:"flex",gap:4,flexShrink:0}}>
                      {ROLE_ORDER.map(role=>{const active=r===role;const info=TEAM_ROLES[role];return(
                        <button key={role} onClick={()=>setRole(e.id,active?"":role)} title={info.label} style={{padding:"3px 8px",border:"1.5px solid "+(active?info.col:"#e5e7eb"),borderRadius:14,background:active?info.bg:"#fff",color:active?info.col:"#9ca3af",cursor:"pointer",fontSize:11,fontWeight:active?600:400}}>{info.icon}</button>
                      );})}
                    </div>
                  </div>
                );})}
              </div>
            </div>))}
          </div>
        </div>
      </div>
      <div style={{padding:"0 18px 18px",display:"flex",gap:10,justifyContent:"flex-end"}}><button onClick={onClose} style={{padding:"8px 16px",border:"1px solid #d1d5db",borderRadius:8,background:"#f9fafb",cursor:"pointer",fontSize:13}}>Hủy</button><button onClick={onSave} disabled={saving} style={{padding:"8px 16px",background:"#059669",color:"#fff",border:"none",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:600}}>{saving?"Đang lưu…":(form.id?"Cập nhật":"Tạo nhiệm vụ")}</button></div>
    </div>
  </div>);
}

// ───── COMPONENT CHÍNH ─────
export default function OtherTasks({ catalog, holidays, currentUser, employees, getEmp, isMobile, inp, showToast, tasksData, setTasksData, uploadFiles, uploadingFiles, openTaskId, onTaskOpened }) {
  // Dùng state chung từ App.jsx nếu được truyền vào (để thông báo chờ duyệt cập nhật ngay lập tức),
  // ngược lại tự tải và quản lý state riêng.
  const [localTasks,setLocalTasks]=useState([]);
  const [loading,setLoading]=useState(!tasksData);
  const tasks=tasksData||localTasks;
  const setTasks=setTasksData||setLocalTasks;
  const [form,setForm]=useState(null);
  const [detail,setDetail]=useState(null);
  const [saving,setSaving]=useState(false);
  const [dateFrom,setDateFrom]=useState(""); const [dateTo,setDateTo]=useState("");
  const [showRejected,setShowRejected]=useState(false);

  const canManage=["admin","director","manager_hcth","manager","deputy_manager"].includes(currentUser?.role);

  const taskStatus=(t)=>{const steps=parseJSON(t.steps,[]);if(steps.length===0)return"pending";const done=steps.filter(s=>s.status==="done").length;if(countOverdueSteps(steps)>0)return"overdue";if(done===steps.length)return"done";return"doing";};

  // Phạm vi xem (nhiệm vụ khác không có phòng ban riêng → suy từ người tham gia = team + chủ trì/phối hợp các bước):
  //  · Admin/BGĐ: tất cả
  //  · Trưởng/Phó phòng (& TP.HCTH): nhiệm vụ MÌNH tham gia HOẶC có nhân viên phòng mình tham gia
  //  · Nhân viên: chỉ nhiệm vụ mình tham gia
  const myEid=currentUser?.employee_id;
  const otherUserDept=getEmp(myEid)?.dept;
  // Nhân viên (staff) được TỰ TẠO "Nhiệm vụ khác" nhưng phải CHỜ Trưởng/Phó phòng duyệt (giống Nhiệm vụ chính)
  const canSelfCreate=currentUser?.role==="staff"&&!!myEid;
  // Ai được DUYỆT việc tự tạo: admin/BGĐ (mọi phòng) hoặc Trưởng/Phó phòng ĐÚNG phòng của người tạo
  const isDeptMgrOf=t=>{if(["admin","director"].includes(currentUser?.role))return true;const isMgr=["manager","deputy_manager","manager_hcth"].includes(currentUser?.role);return isMgr&&!!otherUserDept&&t.dept===otherUserDept;};
  const partOf=t=>{const set=new Set(parseJSON(t.team,[]).map(m=>typeof m==="string"?m:m?.eid).filter(Boolean));parseJSON(t.steps,[]).forEach(s=>{if(s.lead_eid)set.add(s.lead_eid);(Array.isArray(s.collab_eids)?s.collab_eids:parseJSON(s.collab_eids,[])).forEach(c=>set.add(c));});return[...set];};
  const visibleTasks=useMemo(()=>{
    if(["admin","director"].includes(currentUser?.role))return tasks;
    const isMgr=["manager","deputy_manager","manager_hcth"].includes(currentUser?.role);
    return tasks.filter(t=>{const ps=partOf(t);if(myEid&&ps.includes(myEid))return true;if(t.created_by_id===currentUser?.id)return true;if(isMgr&&otherUserDept)return ps.some(eid=>getEmp(eid)?.dept===otherUserDept)||t.dept===otherUserDept;return false;});
  },[tasks,currentUser,myEid,otherUserDept,getEmp]);
  // Việc tự tạo CHỜ DUYỆT + BỊ TỪ CHỐI — tách riêng khỏi lưới nhiệm vụ chính thức
  const pendingApprovals=useMemo(()=>(tasks||[]).filter(t=>t.pending_create&&isDeptMgrOf(t)),[tasks,currentUser,otherUserDept]);
  const myPendingCreate=useMemo(()=>(tasks||[]).filter(t=>t.pending_create&&t.created_by_id===currentUser?.id),[tasks,currentUser]);
  const rejectedEvidence=useMemo(()=>(tasks||[]).filter(t=>t.create_rejected&&(t.created_by_id===currentUser?.id||isDeptMgrOf(t)||partOf(t).includes(myEid))).sort((a,b)=>(b.create_rejected_at||"").localeCompare(a.create_rejected_at||"")),[tasks,currentUser,otherUserDept,myEid]);
  const filteredTasks=useMemo(()=>visibleTasks.filter(t=>!t.pending_create&&!t.create_rejected).filter(t=>{if(dateFrom&&(!t.created||t.created<dateFrom))return false;if(dateTo&&(!t.created||t.created>dateTo))return false;return true;}),[visibleTasks,dateFrom,dateTo]);

  useEffect(()=>{
    if(tasksData){setLoading(false);return;} // đã có dữ liệu từ App.jsx
    (async()=>{setLoading(true);try{const{data}=await supabase.from("other_tasks").select("*").order("created",{ascending:false});setLocalTasks(data||[]);}catch{showToast&&showToast("Lỗi tải nhiệm vụ","error");}setLoading(false);})();
  },[]);

  // Cho phép mở thẳng 1 nhiệm vụ khác cụ thể từ nơi khác (VD: màn "Việc chờ tôi xử lý")
  useEffect(()=>{
    if(!openTaskId||!tasks.length)return;
    const t=tasks.find(x=>x.id===openTaskId);
    if(t)setDetail(t);
    onTaskOpened&&onTaskOpened();
  },[openTaskId,tasks]);

  const openCreate=()=>setForm({name:"",content:"",team:"[]",steps:"[]"});
  const openEdit=(t)=>{setForm({...t});setDetail(null);};

  const saveTask=async()=>{
    if(!form.name?.trim()){showToast&&showToast("Nhập tên nhiệm vụ","error");return;}
    setSaving(true);
    if(form.id){
      const upd={name:form.name,content:form.content,team:form.team};
      const{error}=await supabase.from("other_tasks").update(upd).eq("id",form.id);
      if(!error){setTasks(p=>p.map(x=>x.id===form.id?{...x,...upd}:x));showToast&&showToast("Đã cập nhật nhiệm vụ");setForm(null);}
      else showToast&&showToast("Lỗi: "+(error.message||""),"error");
    }else{
      const selfCreated=canSelfCreate&&!canManage; // nhân viên tự tạo -> chờ duyệt
      const t={id:`ot${Date.now()}`,name:form.name,content:form.content,team:form.team,steps:form.steps||"[]",created:todayStr,created_by:currentUser.full_name,created_by_id:currentUser.id,self_created:selfCreated,pending_create:selfCreated,dept:selfCreated?(otherUserDept||null):null};
      const{error}=await supabase.from("other_tasks").insert(t);
      if(!error){setTasks(p=>[t,...p]);showToast&&showToast(selfCreated?"Đã gửi — chờ Trưởng/Phó phòng duyệt":"Đã tạo nhiệm vụ");setForm(null);}
      else showToast&&showToast("Lỗi: "+(error.message||""),"error");
    }
    setSaving(false);
  };

  // Duyệt / Từ chối việc "Nhiệm vụ khác" do nhân viên tự tạo. Từ chối BẮT BUỘC lý do; GIỮ LẠI làm bằng chứng.
  const approveCreate=async(t)=>{const{error}=await supabase.from("other_tasks").update({pending_create:false}).eq("id",t.id);if(!error){setTasks(p=>p.map(x=>x.id===t.id?{...x,pending_create:false}:x));setDetail(null);showToast&&showToast("Đã duyệt — nhiệm vụ được chính thức ghi nhận");}else showToast&&showToast("Lỗi: "+(error.message||""),"error");};
  const rejectCreate=async(t,reason)=>{const r=(reason||"").trim();if(r.length<5){showToast&&showToast("Bắt buộc nêu rõ lý do từ chối (ít nhất 5 ký tự)","error");return;}const patch={pending_create:false,create_rejected:true,create_reject_reason:r,create_rejected_by:currentUser.full_name,create_rejected_at:nowStr()};const{error}=await supabase.from("other_tasks").update(patch).eq("id",t.id);if(!error){setTasks(p=>p.map(x=>x.id===t.id?{...x,...patch}:x));setDetail(null);showToast&&showToast("Đã từ chối — lý do đã được ghi lại làm bằng chứng");}else showToast&&showToast("Lỗi: "+(error.message||""),"error");};

  const deleteTask=async id=>{if(!await askConfirm("Xóa vĩnh viễn nhiệm vụ này?"))return;const{error}=await supabase.from("other_tasks").delete().eq("id",id);if(error){showToast&&showToast("Chưa xóa được: "+(error.message||""),"error");return;}setTasks(p=>p.filter(x=>x.id!==id));setDetail(null);showToast&&showToast("Đã xóa nhiệm vụ");};
  const updateSteps=async(task,newSteps)=>{const{error,conflict,steps:stepsStr}=await saveSteps(supabase,"other_tasks",task,newSteps);if(conflict){setTasks(p=>p.map(x=>x.id===task.id?{...x,steps:stepsStr}:x));setDetail(null);showToast&&showToast("Có người vừa sửa cùng bước này — đã nạp bản mới nhất, hãy mở lại và thao tác lại","error");return false;}if(!error){setTasks(p=>p.map(x=>x.id===task.id?{...x,steps:stepsStr}:x));setDetail(d=>d&&d.id===task.id?{...d,steps:stepsStr}:d);}else showToast&&showToast("Chưa lưu được bước: "+(error.message||""),"error");return !error;};
  // Cập nhật trường bất kỳ của nhiệm vụ (dùng cho Kết thúc/Khôi phục nhiệm vụ - cột locked)
  const updateTask=async(task,fields)=>{const{error}=await supabase.from("other_tasks").update(fields).eq("id",task.id);if(!error){setTasks(p=>p.map(x=>x.id===task.id?{...x,...fields}:x));setDetail(d=>d&&d.id===task.id?{...d,...fields}:d);}else showToast&&showToast("Lỗi cập nhật nhiệm vụ","error");return !error;};

  return (<div style={{display:"flex",flexDirection:"column",gap:14}}>
    <div style={{display:"flex",justifyContent:"flex-end"}}>{(canManage||canSelfCreate)&&<button onClick={openCreate} style={{background:"#059669",color:"#fff",border:"none",borderRadius:8,padding:isMobile?"6px 12px":"7px 16px",fontSize:isMobile?12:13,cursor:"pointer",fontWeight:500}}>+ {canManage?"Nhiệm vụ khác":"Tự tạo nhiệm vụ khác"}</button>}</div>

    {canSelfCreate&&<div style={{background:"#eff6ff",border:"1px solid #bfdbfe",borderRadius:8,padding:"8px 12px",fontSize:12,color:"#1e40af",lineHeight:1.5}}>ℹ️ "Nhiệm vụ khác" bạn <b>tự tạo</b> sẽ được gửi cho <b>Trưởng/Phó phòng</b> duyệt trước khi chính thức ghi nhận.</div>}

    {pendingApprovals.length>0&&(
      <div style={{background:"#f0fdf4",border:"1px solid #bbf7d0",borderRadius:10,padding:12}}>
        <div style={{fontSize:12.5,fontWeight:700,color:"#15803d",marginBottom:8}}>🆕 Nhân viên tự tạo — chờ bạn duyệt ({pendingApprovals.length})</div>
        <div style={{display:"flex",flexDirection:"column",gap:8}}>{pendingApprovals.map(t=>(
          <div key={t.id} style={{background:"#fff",border:"1px solid #d1fae5",borderRadius:8,padding:"10px 12px",display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap",alignItems:"center"}}>
            <div style={{cursor:"pointer",flex:1,minWidth:160}} onClick={()=>setDetail(t)}><div style={{fontWeight:600,fontSize:13}}>{t.name}</div><div style={{fontSize:11,color:"#6b7280"}}>{t.created_by} tự tạo · {t.created} · {parseJSON(t.steps,[]).length} bước</div></div>
            <div style={{display:"flex",gap:6}}><button onClick={()=>approveCreate(t)} style={{fontSize:12,padding:"5px 12px",border:"none",borderRadius:6,background:"#16a34a",color:"#fff",cursor:"pointer",fontWeight:600}}>✅ Duyệt</button><button onClick={async ()=>{const r=await askPrompt("Lý do từ chối (BẮT BUỘC — sẽ được ghi lại làm bằng chứng, tối thiểu 5 ký tự):","");if(r!==null)rejectCreate(t,r.trim());}} style={{fontSize:12,padding:"5px 12px",border:"1px solid #fca5a5",borderRadius:6,background:"#fff0f0",color:"#dc2626",cursor:"pointer",fontWeight:600}}>❌ Từ chối</button></div>
          </div>))}</div>
      </div>
    )}
    {myPendingCreate.length>0&&(
      <div style={{background:"#fffbeb",border:"1px solid #fde68a",borderRadius:10,padding:"10px 12px"}}>
        <div style={{fontSize:12.5,fontWeight:600,color:"#92400e",marginBottom:6}}>⏳ Việc bạn tự tạo đang chờ duyệt ({myPendingCreate.length})</div>
        <div style={{display:"flex",flexDirection:"column",gap:6}}>{myPendingCreate.map(t=>(
          <div key={t.id} onClick={()=>setDetail(t)} style={{cursor:"pointer",fontSize:12.5,color:"#92400e"}}>• {t.name} <span style={{color:"#b45309",opacity:0.8}}>· gửi {t.created} · chờ Trưởng/Phó phòng duyệt</span></div>
        ))}</div>
      </div>
    )}
    {rejectedEvidence.length>0&&(
      <div style={{background:"#fef2f2",border:"1px solid #fecaca",borderRadius:10,padding:"10px 12px"}}>
        <div onClick={()=>setShowRejected(v=>!v)} style={{fontSize:12.5,fontWeight:700,color:"#b91c1c",cursor:"pointer",display:"flex",justifyContent:"space-between",alignItems:"center"}}><span>🚫 Việc tự tạo bị từ chối — bằng chứng ({rejectedEvidence.length})</span><span>{showRejected?"▲":"▼"}</span></div>
        {showRejected&&<div style={{display:"flex",flexDirection:"column",gap:8,marginTop:8}}>{rejectedEvidence.map(t=>(
          <div key={t.id} onClick={()=>setDetail(t)} style={{cursor:"pointer",background:"#fff",border:"1px solid #fecaca",borderRadius:8,padding:"8px 12px"}}>
            <div style={{fontWeight:600,fontSize:13,color:"#7f1d1d"}}>{t.name}</div>
            <div style={{fontSize:11,color:"#991b1b"}}>{t.created_by} tự tạo · Người từ chối: <b>{t.create_rejected_by||"—"}</b>{t.create_rejected_at?` · ${t.create_rejected_at}`:""}</div>
            {t.create_reject_reason&&<div style={{fontSize:11.5,marginTop:4,fontStyle:"italic",color:"#b91c1c",background:"#fee2e2",padding:"4px 8px",borderRadius:6}}>Lý do: "{t.create_reject_reason}"</div>}
          </div>
        ))}</div>}
      </div>
    )}
    <div style={{background:"#fff",borderRadius:10,border:"1px solid #e5e7eb",padding:"10px 12px",display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
      <span style={{fontSize:12,color:"#6b7280",fontWeight:500}}>📅 Ngày tạo:</span>
      <span style={{fontSize:12,color:"#6b7280"}}>Từ ngày</span>
      <ViDate value={dateFrom} onChange={e=>setDateFrom(e.target.value)} style={{padding:"6px 8px",border:"1px solid #d1d5db",borderRadius:7,fontSize:12}}/>
      <span style={{fontSize:12,color:"#6b7280"}}>Đến ngày</span>
      <ViDate value={dateTo} onChange={e=>setDateTo(e.target.value)} style={{padding:"6px 8px",border:"1px solid #d1d5db",borderRadius:7,fontSize:12}}/>
      {(dateFrom||dateTo)&&<button onClick={()=>{setDateFrom("");setDateTo("");}} style={{padding:"5px 10px",border:"1px solid #d1d5db",borderRadius:7,background:"#f9fafb",cursor:"pointer",fontSize:12,color:"#6b7280"}}>✕ Bỏ lọc ngày</button>}
    </div>

    {loading?(<div style={{padding:40,textAlign:"center",color:"#9ca3af"}}>Đang tải…</div>):filteredTasks.length===0?(
      <div style={{background:"#fff",borderRadius:10,border:"1px solid #e5e7eb",padding:40,textAlign:"center",color:"#9ca3af"}}><div style={{fontSize:40,marginBottom:8}}>📌</div><div style={{fontSize:14,marginBottom:4}}>{visibleTasks.length===0?"Chưa có nhiệm vụ nào":"Không có nhiệm vụ trong khoảng thời gian này"}</div>{canManage&&visibleTasks.length===0&&<div style={{fontSize:12}}>Bấm "+ Nhiệm vụ khác" ở góc trên để tạo mới</div>}</div>
    ):(
      <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"repeat(2,1fr)",gap:12}}>
        {filteredTasks.map(t=>{
          const steps=parseJSON(t.steps,[]);
          const team=parseJSON(t.team,[]);
          const doneSteps=steps.filter(s=>s.status==="done").length;
          const pct=steps.length?Math.round(doneSteps/steps.length*100):0;
          const overdueN=countOverdueSteps(steps);
          const st=taskStatus(t);
          const leader=team.find(m=>m.role==="leader");
          const deputy=team.find(m=>m.role==="deputy");
          const memberCount=team.filter(m=>m.role==="member").length;
          return(<div key={t.id} onClick={()=>setDetail(t)} style={{background:"#fff",borderRadius:12,border:"1px solid #e5e7eb",borderLeft:"4px solid "+(st==="done"?"#16a34a":st==="overdue"?"#dc2626":st==="pending"?"#94a3b8":"#3b82f6"),padding:16,cursor:"pointer"}} onMouseEnter={e=>e.currentTarget.style.boxShadow="0 4px 16px rgba(0,0,0,0.08)"} onMouseLeave={e=>e.currentTarget.style.boxShadow="none"}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8,marginBottom:10}}>
              <div style={{fontWeight:600,fontSize:14,flex:1}}>{t.name}{overdueN>0&&<span style={{marginLeft:6,fontSize:10,background:"#fee2e2",color:"#b91c1c",padding:"1px 7px",borderRadius:8,fontWeight:600,whiteSpace:"nowrap"}}>⚠ {overdueN} trễ</span>}</div>
              <span style={{fontSize:10,fontWeight:600,padding:"2px 8px",borderRadius:8,whiteSpace:"nowrap",background:st==="done"?"#dcfce7":st==="overdue"?"#fee2e2":st==="pending"?"#f1f5f9":"#dbeafe",color:st==="done"?"#15803d":st==="overdue"?"#b91c1c":st==="pending"?"#64748b":"#1d4ed8"}}>{st==="done"?"✅ Hoàn thành":st==="overdue"?"⚠️ Có bước trễ":st==="pending"?"⬜ Chưa bắt đầu":"🔄 Đang thực hiện"}</span>
            </div>
            <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:12}}>
              {leader&&getEmp(leader.eid)&&<span style={{fontSize:11,background:TEAM_ROLES.leader.bg,color:TEAM_ROLES.leader.col,padding:"2px 8px",borderRadius:8}}>⭐ {getEmp(leader.eid)?.name}</span>}
              {deputy&&getEmp(deputy.eid)&&<span style={{fontSize:11,background:TEAM_ROLES.deputy.bg,color:TEAM_ROLES.deputy.col,padding:"2px 8px",borderRadius:8}}>🔹 {getEmp(deputy.eid)?.name}</span>}
              {memberCount>0&&<span style={{fontSize:11,background:"#f1f5f9",color:"#475569",padding:"2px 8px",borderRadius:8}}>👤 +{memberCount} thành viên</span>}
            </div>
            <div><div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:4}}><span style={{color:"#6b7280"}}>Tiến độ</span><span style={{fontWeight:600,color:pct===100?"#15803d":"#1d4ed8"}}>{doneSteps}/{steps.length} bước · {pct}%</span></div><div style={{height:6,background:"#e5e7eb",borderRadius:6,overflow:"hidden"}}><div style={{height:"100%",width:pct+"%",background:pct===100?"#16a34a":"#3b82f6",borderRadius:6}}/></div></div>
          </div>);
        })}
      </div>
    )}

    {form&&<TaskForm form={form} setForm={setForm} onClose={()=>setForm(null)} onSave={saveTask} employees={employees} isMobile={isMobile} inp={inp} saving={saving}/>}
    {detail&&<TaskDetail catalog={catalog} holidays={holidays} showToast={showToast} task={detail} onClose={()=>setDetail(null)} getEmp={getEmp} employees={employees} isMobile={isMobile} onEdit={()=>openEdit(detail)} onDelete={()=>deleteTask(detail.id)} onUpdateSteps={updateSteps} onUpdateTask={updateTask} uploadFiles={uploadFiles} uploadingFiles={uploadingFiles} inp={inp} currentUser={currentUser} canManage={canManage} onApproveCreate={approveCreate} onRejectCreate={rejectCreate} canApproveCreate={isDeptMgrOf(detail)}/>}
  </div>);
}
