import {useEffect,useMemo,useState} from "react"
import {invoke} from "@tauri-apps/api/core"
import {compareConfigs,configText,project,routeGraph,type Graph} from "./infrastructure"
import {likelySecret} from "./security"
import type {NetworkData} from "./NetworkPanel"
import type {inventory} from "./network"
type Rows=ReturnType<typeof inventory>

export function MapView({rows,data}:{rows:Rows,data:NetworkData}){
 const [lab,load]=useState<Graph>(),[selected,pick]=useState("pc"),[page,go]=useState(0),[error,warn]=useState("")
 const graph=useMemo(()=>lab??routeGraph(rows),[lab,rows])
 const byId=new Map(graph.nodes.map(n=>[n.id,n]))
 const current=byId.get(selected)??graph.nodes[0]
 const nearby=graph.links.flatMap(([a,b])=>a===current.id?[b]:b===current.id?[a]:[])
 const shown=nearby.slice(page*6,page*6+6),height=Math.max(1,shown.length)*66
 function focus(id:string){pick(id);go(0)}
 return <>
 <div className="oprow">
 <label>Map a GNS3 project<input type="file" accept=".gns3" onChange={async e=>{
   const f=e.target.files?.[0];e.target.value=""
   if(!f)return
   try{
     if(f.size>8388608)throw Error("Project exceeds 8 MiB.")
     const lab=project(await f.text());load(lab);focus(lab.nodes[0].id);warn("")
   }catch(err){warn(String(err))}
 }}/></label>
 <button disabled={!lab} onClick={()=>{load(undefined);focus("pc");warn("")}}>Saved routes</button>
 </div>
 {error&&<p role="alert">{error}</p>}
 <div className="oprow"><strong>{graph.name}</strong><small>{graph.nodes.length} nodes · {graph.links.length} links</small>
 <select className="last" aria-label="Focus node" value={current.id} onChange={e=>focus(e.target.value)}>
 {graph.nodes.map(n=><option key={n.id} value={n.id}>{n.name}</option>)}</select></div>
 <p>{lab?"Project links · Select a neighbor to explore. Remote compute hosts must be entered manually.":"Configured paths only · Select a route or destination to explore its neighbors."}</p>
 <div className="graph" style={{height}}>
 <svg aria-hidden="true" width="100%" height={height}>{shown.map((_,i)=><line key={i} x1="41%" x2="57%" y1={height/2} y2={33+i*66} stroke="currentColor" strokeWidth="2"/>)}</svg>
 <div className="node center"><b>{current.name}</b><small>{current.detail}</small></div>
 {shown.map((id,i)=>{const n=byId.get(id)!;return <button key={i} className="node" style={{top:4+i*66}} onClick={()=>focus(id)}><b>{n.name}</b><small>{n.detail}</small></button>})}
 {!nearby.length&&<span className="isolated">No linked nodes</span>}
 </div>
 <div className="oprow"><button disabled={!page} onClick={()=>go(page-1)}>Previous</button>
 <small>{nearby.length} links · Page {page+1}</small><button disabled={(page+1)*6>=nearby.length} onClick={()=>go(page+1)}>Next</button>
 {lab?current.launch&&<button className="oprun last" onClick={()=>data.console(current.launch!)}>Review console</button>:
 rows.some(r=>r.id===current.id)&&<button className="oprun last" onClick={()=>data.review(current.id)}>Review profile</button>}
 </div></>
}

type Shelf={entries:[number,string,number][],text:string|null}
export function Backups({rows,data}:{rows:Rows,data:NetworkData}){
 const [entries,list]=useState<Shelf["entries"]>([]),[target,choose]=useState(""),[base,select]=useState(0)
 const [draft,write]=useState(""),[original,read]=useState(""),[busy,lock]=useState(true)
 const [message,tell]=useState(""),[diff,show]=useState<ReturnType<typeof compareConfigs>>()
 const targetName=(r:Rows[number])=>r.name+" · "+r.kind+" · "+r.host+(r.port?":"+r.port:"")
 const targets=Array.from(new Set([...rows.map(targetName),...entries.map(e=>e[1])]))
 const device=target||targets[0]||""
 const versions=entries.filter(e=>e[1]===device)
 async function request(action:string,id?:number,side="base"){
   lock(true);tell("");show(undefined)
   try{
     const text=action==="save"?configText(draft):undefined
     if(text&&likelySecret(text))throw Error("Remove likely credentials before saving.")
     const result=await invoke<Shelf>("configs",{request:action==="save"?{action,target:device,text}:{action,id}})
     list(result.entries)
     if(action==="read"){
       if(side==="base"){read(result.text!);select(id!)}
       else write(result.text!)
     }
     if(action==="save"||action==="delete"){
       const notice=action==="save"?"Configuration backup saved":"Configuration backup removed"
       tell(notice);data.notify(notice);select(0);read("");if(action==="save")write("")
       if(!result.entries.some(e=>e[1]===device)&&!rows.some(r=>targetName(r)===device))choose("")
     }
   }catch(err){tell(String(err))}finally{lock(false)}
 }
 useEffect(()=>{void request("list")},[])
 return <>
 <p>Paste or import a sanitized configuration. Windows protects the text for this account. Device labels and dates remain visible. No commands are sent. Closing this view discards unsaved edits.</p>
 <fieldset className="backup" disabled={busy}>
 <label>Device<select aria-label="Backup device" value={device} onChange={e=>{choose(e.target.value);select(0);read("");write("");show(undefined);tell("")}}>
 {!device&&<option value="">Save a profile first</option>}{targets.map(t=><option key={t}>{t}</option>)}</select></label>
 <div className="oprow"><label>Import text<input type="file" accept=".txt,.cfg,.conf" onChange={async e=>{
 const file=e.target.files?.[0];e.target.value="";if(!file)return
 lock(true)
 try{if(file.size>24576)throw Error("File exceeds 24 KiB.");write(configText(new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer())));show(undefined);tell("")}
 catch(e){tell(String(e))}finally{lock(false)}
 }}/></label><button className="last oprun" disabled={!device||!draft.trim()} onClick={()=>request("save")}>Save version</button></div>
 <textarea aria-label="Configuration text" placeholder="Configuration text · 24 KiB / 1,200 lines" maxLength={24576} autoComplete="off" spellCheck={false} value={draft} onChange={e=>{write(e.target.value);show(undefined)}}/>
 <div className="oprow"><strong>{versions.length} versions</strong><button disabled={!base||!draft} onClick={()=>{try{show(compareConfigs(original,draft));tell("")}catch(e){tell(String(e))}}}>Compare with draft</button>
 <button onClick={()=>{select(0);read("");write("");show(undefined);tell("")}}>Clear editor</button></div>
 {versions.map(([id,,when])=><div className="oprow" key={id}><small>#{id} · {new Date(when*1000).toLocaleString()}</small>
 <button aria-pressed={base===id} onClick={()=>request("read",id)}>Use as baseline</button>
 <button onClick={()=>request("read",id,"draft")}>Load into editor</button>
 <button className="last" onClick={()=>{if(confirm("Permanently delete configuration version #"+id+"?"))void request("delete",id)}}>Delete</button></div>)}
 </fieldset>
 <p role="status">{message}</p>
 {diff&&<><b>Baseline #{base} · {diff.filter(l=>l.mark==="+").length} added · {diff.filter(l=>l.mark==="-").length} removed</b>
 <pre>{diff.map((l,i)=><span className={l.mark==="+"?"added":l.mark==="-"?"removed":""} key={i}>{String(l.from||"").padStart(4)} {String(l.to||"").padStart(4)} {l.mark} {l.line}{"\n"}</span>)}</pre></>}
 </>
}

export function Health({data}:{data:NetworkData}){
 const [now,tick]=useState(Date.now)
 useEffect(()=>{const timer=setInterval(()=>tick(Date.now()),1000);return()=>clearInterval(timer)},[])
 return <>
 <p>Session activity updates every second. A quiet terminal may still be connected. No reachability checks run.</p>
 {data.sessions.map(t=><div key={t.id} className="oprow"><strong>{t.title} · {t.id}</strong><b className={t.ended?"":"live"}>{t.ended?"Ended":"Open"}</b>
 <small>{t.received.toLocaleString()} bytes received · {t.lastOutput?"Last output "+Math.max(0,Math.floor((now-t.lastOutput)/1000))+" s ago":"Awaiting output"}</small></div>)}
 {!data.sessions.length&&<p>No sessions open.</p>}
 <div className="oprow"><strong>Notifications · {data.notes.length}</strong><button className="last" onClick={data.clear}>Clear notifications</button></div>
 <small>Last 100 events in this window. Terminal content is excluded.</small>
 {data.notes.map((n,i)=><div className="oprow" key={i}><small>{new Date(n.when).toLocaleTimeString()}</small>{n.message}</div>)}
 </>
}
