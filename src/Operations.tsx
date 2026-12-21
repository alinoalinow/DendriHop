import {useEffect,useRef,useState} from "react"
import {invoke} from "@tauri-apps/api/core"
import {Activity,Download,X} from "lucide-react"
import type {Tab} from "./terminal"

import {NetworkPanel,type NetworkData} from "./NetworkPanel"
import Assistant from "./Assistant"
const tools={
 Monitor:[],
 Toolbox:["Ping","Trace","DNS","TCP","SSH","HTTP","HTTPS","TLS","Interfaces","Routes"],
 Network:[],
 Docker:["Containers","Images","Stats","Logs","Inspect","Container shell","Start","Stop","Restart"],
 Kubernetes:["Contexts","Namespaces","Pods","Services","Deployments","Pod logs","Manifest","Rollout restart","Pod shell"],
 Cloud:["AWS","Azure","Google Cloud"],
 Git:["Status","Branches","History","Diff","Checkout","Commit staged","Pull","Push"],
 SQLite:["Schema","Query","Write"],
 Assistant:[]
}
type Page=keyof typeof tools
const tips:Record<Page,string>={
 Network:"Explore devices, compare configurations and review session health locally.",
 Assistant:"Optional GPT and MCP requests · No automatic actions. Treat replies as untrusted text.",
 Monitor:"Linux over SSH · Read-only samples from all open SSH sessions. History stays in this panel.",
 Toolbox:"Check one authorized endpoint. HTTP uses HEAD, SSH checks the server banner. No login is attempted.",
 Docker:"Uses docker.exe and its active endpoint. Inspect and logs may contain secrets.",
 Kubernetes:"Uses kubectl.exe and your kubeconfig permissions. Use trusted contexts only. Manifests may contain secrets.",
 Cloud:"List virtual machines using your signed-in AWS CLI, Azure CLI or Google Cloud CLI and current account defaults.",
 Git:"Choose a trusted repository when prompted. Git uses its configured hooks and remotes. Pull uses fast-forward only.",
 SQLite:"Choose an existing database per operation. Read up to 250 rows. Write accepts a confirmed INSERT, UPDATE or DELETE."
}
const values=["Logs","Inspect","Start","Stop","Restart","Container shell","Pod shell","Pod logs","Manifest","Rollout restart","Checkout","Commit staged","Query","Write"]
const ports:Record<string,number>={TCP:443,HTTP:80,HTTPS:443,TLS:443,SSH:22}
const exportText=(text:string)=>invoke("save_report",{text}).catch(e=>alert(String(e)))
type Point={time:string,data:Record<string,string>,error?:string}
function unpack(text:string){
 const data:Record<string,string>=Object.create(null)
 for(const line of text.split(/\r?\n/)){
   const i=line.indexOf("=")
   if(i<1)continue
   const key=line.slice(0,i)
   data[key]=(data[key]?data[key]+"\n":"")+line.slice(i+1)
 }
 return data
}
function Monitor({tabs}:{tabs:Tab[]}){
 const [pause,setPause]=useState(true),[seconds,interval]=useState(10),[limit,threshold]=useState(85)
 const [history,set]=useState<Record<number,Point[]>>({})
 const ids=tabs.map(t=>t.id).join(",")
 useEffect(()=>{
   if(pause||!ids)return
   let done=false,timer:number
   async function tick(){
     await Promise.all(ids.split(",").map(async id=>{
       const p:Point={time:new Date().toISOString(),data:{}}
       try{p.data=unpack(await invoke<string>("sample",{id:Number(id)}))}
       catch(e){p.error=String(e)}
       const n=Number(id)
       if(!done)set(h=>({...h,[n]:[...(h[n]||[]).slice(-44),p]}))
     }))
     if(!done)timer=window.setTimeout(tick,seconds*1000)
   }
   void tick()
   return ()=>{done=true;clearTimeout(timer)}
 },[ids,pause,seconds])
 return <>
 <div className="oprow">
 <button onClick={()=>setPause(!pause)}>{pause?"Start monitoring":"Pause"}</button>
 <label>Refresh <select value={seconds} onChange={e=>interval(+e.target.value)}>{[5,10,30,60].map(s=><option key={s} value={s}>{s}s</option>)}</select></label>
 <label>Alert at (%) <input type="number" min={1} max={100} value={limit} onChange={e=>threshold(Math.min(100,Math.max(1,+e.target.value)))}/></label>
 <button className="last" onClick={()=>exportText(JSON.stringify(history,null,2))}><Download/>Export history</button>
 </div>
 {!tabs.length&&<div className="opempty"><Activity/><h3>No live SSH sessions</h3>Connect to a Linux server, then return to Monitor.</div>}
 {tabs.map(t=>{
   const points=history[t.id]||[],p=points.at(-1),d=p?.data||{}
   return <div key={t.id} className="opcard"><strong>{t.endpoint}</strong> <small>{p&&new Date(p.time).toLocaleTimeString()} · {points.length} samples</small>
   {!p?<p>{pause?"Ready to sample":"Sampling…"}</p>:p.error?<p className="alarm">{p.error}</p>:<>
   <p>{["host","os","kernel","uptime","load","network"].map(k=>k+" "+(d[k]||"unavailable (no output)")).join("  ·  ")}</p>
   <div className="opmetrics">{["cpu","ram","swap","disk"].map(k=>{
     const n=Number(d[k])
     return <div key={k} className={n>=limit?"alarm":""}>{k==="disk"?"Disk /":k.toUpperCase()} <b>{Number.isFinite(n)?n+"%":d[k]||"No data from Linux"} {n>=limit?"⚠":""}</b>
     <svg viewBox="0 0 180 44" aria-label={k+" history"}>{points.map((v,i)=>Number.isFinite(Number(v.data[k]))&&<rect key={i} x={i*4} width="3" height={Math.max(1,+v.data[k]*.42)} y={43-+v.data[k]*.42} fill="currentColor"/>)}</svg></div>
   })}</div>
   {["process","service"].map(k=><details key={k}><summary>{k==="process"?"Top processes":"Services · first 80"}</summary><pre>{d[k]||"Unavailable · no output from "+(k==="process"?"ps":"systemctl")}</pre></details>)}
   </>}
   </div>
 })}
 </>
}
export function Operations({tabs,close,terminal,data,startNetwork}:{data:NetworkData,startNetwork:boolean,tabs:Tab[],close:()=>void,terminal:(id:number,label:string)=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 const [page,show]=useState<Page>(startNetwork?"Network":"Monitor"),[action,choose]=useState("")
 const [target,input]=useState(""),[port,setPort]=useState(443),[context,setContext]=useState(""),[namespace,setNamespace]=useState("default")
 const [result,display]=useState(""),[busy,setBusy]=useState(false),[watch,setWatch]=useState(false),[failed,fail]=useState(false)
 const baseline=useRef({key:"",text:""})
 const [diff,compare]=useState(""),[model,setModel]=useState(""),[note,annotate]=useState("")
 async function explain(){
   const latest=result.split("\n\n")[0].split("\n").slice(1).join("\n")
   const status=/timed out|timeout/i.test(latest)?"timeout":/refused/i.test(latest)?"connection refused":/certificate|schannel/i.test(latest)?"certificate error":/could not resolve|non-existent domain/i.test(latest)?"name resolution failed":/HTTP\/\S+ 4\d\d/.test(latest)?"HTTP client error":/HTTP\/\S+ 5\d\d/.test(latest)?"HTTP server error":/[1-9]\d*% loss/.test(latest)?"packet loss":failed?"tool failed":"tool completed"
   setBusy(true)
   try{annotate(await invoke<string>("operate",{request:{action:"Explain",target:action,context:status,namespace:model,port:1}}))}
   catch(e){annotate(String(e))}
   finally{setBusy(false)}
 }
 useEffect(()=>{ref.current?.showModal()},[])
 function select(a:string){
   annotate("");choose(a);setPort(ports[a]||443);display("");fail(false);compare("")
 }
 const network=page==="Toolbox"&&!["Interfaces","Routes"].includes(action)
 const need=network||values.includes(action)
 const kube=page==="Kubernetes"&&action!=="Contexts"
 const frozen=busy||watch
 async function run(repeat=false){
   annotate("");setBusy(true);fail(false);compare("")
   const request={action,target:need?target:"",context,namespace,port}
   const stamp=new Date().toLocaleTimeString()+"  "+action+"  "+(network?target+(ports[action]?" · "+port:""):"")+"\n"
   try{
     if(action.endsWith(" shell")){
       terminal(await invoke<number>("tool_terminal",{request}),action+" · "+target);return
     }
     const text=await invoke<string>("operate",{request})
     if(action==="Manifest"){
       const key=JSON.stringify(request)
       if(baseline.current.key===key){
         const before=baseline.current.text.split("\n"),after=text.split("\n")
         compare(Array.from({length:Math.max(before.length,after.length)},(_,i)=>before[i]===after[i]?"":"Line "+(i+1)+"\n− "+(before[i]??"")+"\n+ "+(after[i]??"")).filter(Boolean).join("\n")||"No changes")
       }
       baseline.current={key,text}
     }
     display(old=>stamp+text+(repeat?"\n\n"+old.slice(0,32000):""))
   }catch(e){fail(true);display(old=>stamp+String(e)+(repeat?"\n\n"+old.slice(0,32000):""))}
   finally{setBusy(false)}
 }
 useEffect(()=>{
   if(watch&&!busy){
     const timer=setTimeout(()=>void run(true),15000)
     return ()=>clearTimeout(timer)
   }
 },[watch,busy])
 const quit=()=>{if(busy)void invoke("cancel_operation");close()}
 const sql=action==="Query"||action==="Write"
 return <dialog className="ops" ref={ref} onCancel={quit}>
 <div className="oprow"><Activity/><strong>Operations</strong><button className="last" aria-label="Close operations" onClick={quit}><X/></button></div>
 <div className="oprow opnav">{(Object.keys(tools) as Page[]).map(k=><button disabled={frozen} key={k} className={page===k?"selected":""} onClick={()=>{if(k!==page){show(k);input("");select(tools[k][0]||"")}}}>{k}</button>)}</div>
 <p>{tips[page]}</p>
 {page==="Network"?<NetworkPanel data={data} save={exportText}/>:page==="Assistant"?<Assistant/>:page==="Monitor"?<Monitor tabs={tabs}/>:<>
 <fieldset disabled={frozen} className="oprow">
 <select aria-label="Operation" value={action} onChange={e=>{select(e.target.value);if(!network)input("")}}>{tools[page].map(k=><option key={k}>{k}</option>)}</select>
 {kube&&<><input aria-label="Context" placeholder="Context" value={context} onChange={e=>setContext(e.target.value)}/><input aria-label="Namespace" placeholder="Namespace" value={namespace} onChange={e=>setNamespace(e.target.value)}/></>}
 {need&&(sql?<textarea placeholder="SQL statement" value={target} onChange={e=>input(e.target.value)}/>:<input style={{flex:1}} placeholder={network?"Hostname or IP":page==="Docker"?"Container":page==="Git"?action==="Checkout"?"Local branch":"Commit message":action.startsWith("Pod")?"Pod":"Deployment"} value={target} onChange={e=>input(e.target.value)}/>)}
 {ports[action]&&<label>Port <input type="number" value={port} min="1" max="65535" onChange={e=>setPort(+e.target.value)}/></label>}
 <button className="oprun" disabled={need&&!target.trim()||kube&&(!context||!namespace)} onClick={()=>void run()}>{busy?"Running…":"Run"}</button>
 </fieldset>
 <div className="oprow">
 {action==="TCP"&&<button disabled={!target||busy&&!watch} onClick={()=>{if(!watch)void run();setWatch(!watch)}}>{watch?"Stop watching":"Watch every 15s"}</button>}
 {busy&&<button onClick={()=>{setWatch(false);void invoke("cancel_operation")}}>Cancel</button>}
 {action==="Manifest"&&<small>Run twice to compare deployment snapshots.</small>}
 {result&&<button className="last" onClick={()=>exportText(result+"\n"+diff)}><Download/>Export result</button>}
 </div>
 {page==="Toolbox"&&result&&!frozen&&<div className="oprow"><input placeholder="Local Ollama model" value={model} onChange={e=>setModel(e.target.value)}/><button disabled={!model} onClick={()=>void explain()}>Explain with AI</button><small>Review the summary before sending.</small></div>}
 {note&&<details open><summary>AI explanation · verify independently</summary><pre>{note}</pre></details>}
 {diff&&<details open><summary>Changes since previous request</summary><pre>{diff}</pre></details>}
 {result?<pre className={failed?"alarm":""}>{result}</pre>:<div className="opempty">{busy?"Waiting for response…":"Choose an operation and run it to see results here."}</div>}
 </>}
 </dialog>
}
