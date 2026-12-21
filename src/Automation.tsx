import {searchItems} from "./desk"
import {likelySecret} from "./security"
import {useEffect,useRef,useState} from "react"
import {invoke} from "@tauri-apps/api/core"
import {Workflow,X,ArrowUp,Trash2} from "lucide-react"
import type {Tab} from "./terminal"
import {Journal} from "./Journal"
import {brief,type Summary,starter,step,actions,conditions,parse,validate,renderSnippet,execute,preview,type Plan,type Step,type Target} from "./workflow"
import "./automation.css"

const key="dh.automation.1"
type Book={plans:Plan[],snippets:{name:string,body:string,favorite?:boolean}[]}
function read():Book{
 const raw=localStorage.getItem(key)
 if(!raw)return {plans:[],snippets:[]}
 const b:Book=JSON.parse(raw)
 if(!Array.isArray(b.plans)||!Array.isArray(b.snippets)||b.plans.length>50||b.snippets.length>50)throw Error("Invalid library")
 b.plans.forEach(validate)
 for(const s of b.snippets){
  if(s.favorite!==undefined&&typeof s.favorite!=="boolean"||typeof s.name!=="string"||typeof s.body!=="string")throw Error("Invalid snippet")
  renderSnippet(s.body,"sample")
 }
 return b
}
export default function Automation({tabs,close,journal,scripts,history,recordCopy,clear}:{journal:boolean,scripts:boolean,history:string[],recordCopy:(s:string)=>void,clear:()=>void,tabs:Tab[],close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 const isolated=useRef(false)
 const [book,setBook]=useState<Book>({plans:[],snippets:[]}),[writable,enable]=useState(false)
 const [page,show]=useState(journal?"Journal":scripts?"Scripts":"Workflow"),[plan,set]=useState<Plan>(starter)
 const [summary,report]=useState<(Summary&{retry:Target[]})>()
 const [draft,prepare]=useState("")
 const [targets,pick]=useState<Target[]>([]),[service,parameter]=useState("")
 const [manifest,edit]=useState(JSON.stringify(starter,null,2))
 const [needle,filter]=useState(""),[only,restrict]=useState(false)
 const matches=searchItems(book.snippets.map((s,i)=>({label:s.name,detail:s.body,kind:s.favorite?"favorite":"",i,favorite:s.favorite})).filter(s=>!only||s.favorite),needle)
   .sort((a,b)=>Number(!!b.favorite)-Number(!!a.favorite))
 const [title,name]=useState(""),[body,write]=useState(""),[variable,bind]=useState("")
 const savedSnippet=book.snippets.find(s=>s.name===title)
 const [time,schedule]=useState(""),[review,display]=useState(""),[busy,lock]=useState(false)
 const [log,record]=useState(""),[error,warn]=useState("")
 const controller=useRef<AbortController|null>(null)
 const pending=useRef<number>(0)
 const options=[{id:0,label:"This PC · Windows"},...tabs.map(t=>({id:t.id,label:t.endpoint+" · SSH #"+t.id}))]
 useEffect(()=>{
   ref.current?.showModal()
   invoke<boolean>("smoke_mode").then(test=>{
    if(test){isolated.current=true;enable(true);return}
    try{setBook(read());enable(true)}catch{warn("Could not read the library. Saving is disabled to preserve your data.")}
   })
   return ()=>clearTimeout(pending.current)
 },[])
 function save(b:Book){
   if(!writable)return
   if(!isolated.current&&JSON.stringify(read())!==JSON.stringify(book))throw Error("Library changed in another window. Reopen Automation.")
   if(b.plans.length>50||b.snippets.length>50)throw Error("Limit of 50 entries per library")
   if(!isolated.current)localStorage.setItem(key,JSON.stringify(b))
   setBook(b)
 }
 function attempt(f:()=>void){warn("");try{f()}catch(e){warn(String(e))}}
 function patch(change:Partial<Plan>){set({...plan,...change})}
 function change(i:number,v:Partial<Step>){patch({steps:plan.steps.map((s,j)=>j===i?{...s,...v}:s)})}
 function cancel(){
   if(controller.current){controller.current.abort();void invoke("cancel_workflow");return}
   clearTimeout(pending.current);lock(false);display("");record("Cancelled")
 }
 function check(){
   const summary=preview(plan,targets,service)
   const delay=time?Date.parse(time)-Date.now():0
   if(time&&(!Number.isFinite(delay)||delay<1||delay>86400000))throw Error("Choose a time within the next 24 hours")
   lock(true);record("");report(undefined)
   if(delay){
     record("Waiting for review at "+time+". Keep this panel open.")
     pending.current=window.setTimeout(()=>display(summary),delay)
   }else display(summary)
 }
 async function start(){
   if(controller.current)return
   if(targets.some(t=>!options.some(o=>o.id===t.id&&o.label===t.label))){warn("A target disconnected. Review the targets again.");display("");lock(false);pick([]);return}
   const c=new AbortController();controller.current=c
   display("");record("")
   try{
    const result=await execute(plan,targets,service,c.signal,
      (id,action,value,seconds)=>invoke<string>("workflow_step",{id,action,value,seconds}),
      msg=>confirm(msg),s=>record(old=>(new Date().toLocaleTimeString()+"  "+s+"\n"+old).slice(0,32000)))
    report({...result,retry:targets.filter(t=>result.failedIds.includes(t.id))})
   }catch(e){warn(String(e))}
   finally{controller.current=null;lock(false)}
 }
 function savePlan(){
  validate(plan)
  if(book.plans.some(p=>p.name===plan.name)&&!confirm("Replace saved workflow?"))return
  save({...book,plans:[plan,...book.plans.filter(p=>p.name!==plan.name)]})
 }
 function saveSnippet(){
   if(likelySecret(title)||likelySecret(body))throw Error("Remove possible credentials before saving a script.")
   renderSnippet(body,"sample")
   if(!title.trim())throw Error("Enter a name")
   if(book.snippets.some(s=>s.name===title)&&!confirm("Replace saved snippet?"))return
   save({...book,snippets:[{name:title,body,favorite:savedSnippet?.favorite??false},...book.snippets.filter(s=>s.name!==title)]})
 }
 return <dialog className="ops flow" ref={ref} onCancel={e=>{if(busy){e.preventDefault();cancel()}else close()}}>
 <div className="oprow"><Workflow/><strong>Automation</strong>
 {["Workflow","Scripts","Extensions","Journal"].map(k=><button key={k} disabled={busy} className={page===k?"selected":""} onClick={()=>{if(k!==page)prepare("");show(k);warn("")}}>{k}</button>)}
 <button className="last" disabled={busy} aria-label="Close automation" onClick={close}><X/></button></div>
 {error&&<p className="alarm" role="alert">{error}</p>}
 {page==="Journal"&&<Journal draft={draft}/>}
 {page==="Workflow"&&<>
 {busy?<div className="oprow">
 {review&&<><pre className="preview">{review}</pre><button className="oprun" onClick={()=>void start()}>Approve and run</button></>}
 <button onClick={cancel}>Cancel</button></div>:<>
 <div className="oprow">
 <select aria-label="Templates" value="" onChange={e=>{const n=Number(e.target.value);set(n===-1?starter:n===-2?{...starter,name:"Service check",steps:[step("Service"),{...step("Clock"),when:"After failure"}],stop:false}:book.plans[n]);pick([]);schedule("");parameter("")}}>
 <option value="" disabled>Load template…</option><option value="-1">System overview</option><option value="-2">Service check</option>
 {book.plans.map((p,i)=><option key={i} value={i}>Saved · {p.name}</option>)}</select>
 <input aria-label="Workflow name" value={plan.name} maxLength={60} onChange={e=>patch({name:e.target.value})}/>
 <button disabled={!writable} onClick={()=>attempt(savePlan)}>Save</button>
 <button disabled={!writable||!book.plans.some(p=>p.name===plan.name)} onClick={()=>attempt(()=>{if(confirm("Delete this saved workflow?"))save({...book,plans:book.plans.filter(p=>p.name!==plan.name)})})}>Delete</button>
 <button onClick={()=>{edit(JSON.stringify(plan,null,2));show("Extensions")}}>View JSON</button>
 </div>
 <div className="flowgrid"><div className="opcard"><strong>Steps</strong>
 {plan.steps.map((s,i)=><div className="step" key={i}><b>{i+1}</b>
 <select aria-label={"Action "+(i+1)} value={s.action} onChange={e=>change(i,{action:e.target.value as Step["action"]})}>{actions.map(a=><option key={a}>{a}</option>)}</select>
 <select aria-label={"Condition "+(i+1)} value={s.when} onChange={e=>change(i,{when:e.target.value as Step["when"]})}>{conditions.map(a=><option key={a}>{a}</option>)}</select>
 <button aria-label="Move up" disabled={!i} onClick={()=>{const list=plan.steps.slice();list.splice(i-1,0,...list.splice(i,1));patch({steps:list})}}><ArrowUp/></button>
 <button aria-label="Remove step" disabled={plan.steps.length===1} onClick={()=>patch({steps:plan.steps.filter((_,j)=>i!==j)})}><Trash2/></button></div>)}
 <button disabled={plan.steps.length>=12} onClick={()=>patch({steps:[...plan.steps,step("Clock")]})}>+ Add step</button>
 {plan.steps.some(s=>s.action==="Service")&&<label>Service name<input value={service} onChange={e=>parameter(e.target.value)}/></label>}
 {plan.stop&&plan.steps.some(s=>s.when==="After failure")&&<p className="alarm">Turn off Stop on failure to reach failure branches.</p>}
 </div><div className="opcard"><strong>Targets</strong>
 <p>Choose this PC or connected Linux SSH sessions. Mark production hosts before review.</p>
 {options.map(t=>{
   const selected=targets.find(x=>x.id===t.id)
   return <div key={t.id} className="target"><label><input type="checkbox" checked={!!selected} onChange={()=>pick(selected?targets.filter(x=>x.id!==t.id):[...targets,{...t,production:false}])}/>{t.label}</label>
   {selected&&<label className="alarm"><input type="checkbox" checked={selected.production} onChange={()=>pick(targets.map(x=>x.id===t.id?{...x,production:!x.production}:x))}/>Production</label>}</div>
 })}
 <label>Schedule review · optional, local time<input type="datetime-local" value={time} onChange={e=>schedule(e.target.value)}/></label>
 <small>Keep this panel open. Approval is always required.</small>
 </div></div>
 <div className="oprow">
 {(["timeout","retries","parallel"] as const).map((k,i)=><label key={k}>{["Timeout (s)","Retries","Parallel targets"][i]}<input type="number" min={[2,0,1][i]} max={[30,2,2][i]} value={plan[k]} onChange={e=>patch({[k]:+e.target.value})}/></label>)}
 <label><input type="checkbox" checked={plan.stop} onChange={()=>patch({stop:!plan.stop})}/>Stop on failure</label>
 <button className="last oprun" onClick={()=>attempt(check)}>{time?"Schedule review":"Preview run"}</button></div>
 </>}
 {summary&&!busy&&<div className="opcard outcome"><strong>Last run · {summary.status}</strong>
 <p>{summary.passed} passed · {summary.failed} failed · {summary.skipped} skipped</p>
 {summary.tips.length>0&&<><strong>Offline suggestions</strong>{summary.tips.map(t=><p key={t}>{t}</p>)}</>}
 <div className="oprow">
 <button onClick={()=>{prepare(brief(summary));show("Journal")}}>Draft journal entry</button>
 {summary.retry.length>0&&<button onClick={()=>{
  const available=summary.retry.filter(t=>options.some(o=>o.id===t.id&&o.label===t.label))
  pick(available);schedule("");warn(available.length!==summary.retry.length?"Disconnected targets omitted. Review the current steps before running.":"")
 }}>Select failed targets ({summary.retry.length})</button>}</div>
 <small>Only counts, outcome and general suggestions go into the draft. Review before saving.</small></div>}
 {log&&<><small>Recent events · memory only · newest first</small><pre className="events">{log}</pre></>}
 </>}
 {page==="Scripts"&&<>
 <p>Save commands or multiline scripts locally as plain text. Keep credentials out. Use {"{{value}}"} for a parameter. Copying never runs a script.</p>
 <div className="oprow">
 <input type="search" aria-label="Search scripts" placeholder="Search names and commands" value={needle} onChange={e=>filter(e.target.value)}/>
 <button aria-pressed={only} onClick={()=>restrict(!only)}>Favorites only</button>
 <small role="status">{matches.length} of {book.snippets.length}</small>
 <button onClick={()=>{name("");write("");bind("")}}>New script</button></div>
 <div className="oprow"><select aria-label="Saved scripts" value="" onChange={e=>{const s=book.snippets[+e.target.value];name(s.name);write(s.body);bind("")}}><option value="" disabled>Saved scripts…</option>{matches.map(s=><option key={s.i} value={s.i}>{s.favorite?"★ ":""}{s.label}</option>)}</select>
 <input aria-label="Script name" placeholder="Script name" maxLength={60} value={title} onChange={e=>name(e.target.value)}/>
 <button disabled={!writable} onClick={()=>attempt(saveSnippet)}>Save</button>
 <button disabled={!writable||!savedSnippet} aria-pressed={!!savedSnippet?.favorite} onClick={()=>attempt(()=>save({...book,snippets:book.snippets.map(s=>s===savedSnippet?{...s,favorite:!s.favorite}:s)}))}>{savedSnippet?.favorite?"Unfavorite":"Favorite"}</button>
 <button disabled={!body} onClick={()=>{name(title.slice(0,54)+" copy");bind("")}}>Duplicate</button>
 <button disabled={!writable||!book.snippets.some(s=>s.name===title)} onClick={()=>attempt(()=>{if(confirm("Delete saved script?"))save({...book,snippets:book.snippets.filter(s=>s.name!==title)})})}>Delete</button></div>
 <textarea aria-label="Command or script" placeholder="Command or script" value={body} maxLength={4096} onChange={e=>write(e.target.value)}/>
 <div className="oprow"><input aria-label="Parameter value" placeholder="Parameter value" value={variable} onChange={e=>bind(e.target.value)}/>
 <button className="oprun" onClick={()=>attempt(()=>{const value=renderSnippet(body,variable);if(likelySecret(value))throw Error("Remove possible credentials before copying a script.");void navigator.clipboard.writeText(value).then(()=>{if(!body.includes("{{value}}"))recordCopy(value)}).catch(()=>warn("Clipboard unavailable"))})}>Copy script</button></div>
 <details><summary>Copied commands · {history.length}</summary>
 <p>In memory only. Parameterized scripts and terminal keystrokes are excluded. Selecting a command fills the editor.</p>
 <button onClick={clear}>Clear history</button>
 {history.map((text,i)=><button className="past" key={i} onClick={()=>{write(text);name("");bind("")}}>{text}</button>)}</details>
 </>}
 {page==="Extensions"&&<>
 <p>Workflow manifest · API 1 · system.read. Review JSON before loading. Native code and unknown actions are blocked.</p>
 <textarea aria-label="Extension JSON" value={manifest} maxLength={16384} onChange={e=>edit(e.target.value)}/>
 <div className="oprow"><button onClick={()=>void navigator.clipboard.writeText(manifest).catch(()=>warn("Clipboard unavailable"))}>Copy JSON</button>
 <button className="oprun" onClick={()=>attempt(()=>{const p=parse(manifest);set(p);pick([]);parameter("");schedule("");record("");show("Workflow")})}>Validate and load</button></div>
 </>}
 </dialog>
}
