import React,{useEffect,useRef,useState} from "react"
import {invoke} from "@tauri-apps/api/core"
import {Folder,File,X} from "lucide-react"
import {DeviceProfile,checkedDevice,defaults} from "./layout"
import "./tools.css"

type NodeLaunch=[string,number,string,string]
export type Launch=[]|NodeLaunch
const nodeName=(n:Launch)=>[n[3],n[2]].filter(Boolean).join(" / ").slice(0,80)
type Close={close:()=>void}
function useTask(){
  const [busy,set]=useState(false),[message,say]=useState("")
  async function run(work:()=>Promise<void>){
    set(true);say("")
    try{await work()}catch(error){say(String(error))}finally{set(false)}
  }
  return {busy,message,run,say}
}
function Panel({dock,title,task,children,close,extra}:Close & {dock?:boolean,extra?:React.ReactNode,title:string,task:ReturnType<typeof useTask>,children:React.ReactNode}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{if(!dock)ref.current?.showModal()},[])
  return <dialog open={dock||undefined} aria-label={title} className={dock?"tools dock":"tools"} ref={ref} onCancel={e=>{e.preventDefault();if(!task.busy)close()}}>
    <div><strong>{title}</strong><button className="last" aria-label="Close" disabled={task.busy} onClick={close}><X/></button></div>
    <fieldset disabled={task.busy}>{children}</fieldset>
    {extra}<output>{task.busy?"Working…":task.message}</output>
  </dialog>
}
export function Device({launch,opened,close,profiles,initial,update}:Close & {profiles:DeviceProfile[],initial?:DeviceProfile,update:(d:DeviceProfile[])=>void,launch:Launch,opened:(id:number,label:string,ref?:string)=>void}){
  const task=useTask()
  const [ports,list]=useState<string[]>([])
  const [s,set]=useState(initial?.settings??{...defaults,protocol:launch.length?"GNS3":"Telnet",host:launch[0]??"127.0.0.1",port:launch[1]??23})
  const [name,rename]=useState(initial?.name??nodeName(launch))
  const [filter,search]=useState("")
  const [nodes,loadNodes]=useState<NodeLaunch[]>([])
  const [command,setCommand]=useState("")
  useEffect(()=>{if(s.protocol==="GNS3")invoke<string>("console_command").then(setCommand).catch(e=>task.say(String(e)))},[s.protocol])
  const matches=nodes.map((n,i)=>({n,i})).filter(({n})=>(nodeName(n)+" "+n[1]).toLowerCase().includes(filter.toLowerCase()))
  function saveLocalNodes(){
    try{
      const names=new Set(profiles.map(p=>p.name.toLowerCase()))
      const additions:DeviceProfile[]=[]
      for(const {n} of matches){
        const name=nodeName(n)||"Node "+n[1]
        if(!n[0]||names.has(name.toLowerCase()))continue
        names.add(name.toLowerCase())
        additions.push(checkedDevice({id:Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"),name,settings:{...defaults,protocol:"GNS3",host:n[0],port:n[1]}}))
      }
      if(!additions.length)return task.say("No new local nodes in this selection.")
      if(!confirm("Save "+additions.length+" local node profiles? Remote nodes and duplicate names will be skipped."))return
      update([...profiles,...additions])
      task.say("Saved "+additions.length+" nodes. Review the ports before connecting.")
    }catch(e){task.say(String(e))}
  }
  function chooseNode(n:NodeLaunch){
    choose("");rename(nodeName(n));set({...s,host:n[0],port:n[1],echo:false,crlf:true})
    task.say(n[0]?"Review the console address before connecting.":"Enter the compute host for this node.")
  }
  const [ref,choose]=useState(initial?.id??"")
  function load(p?:DeviceProfile){choose(p?.id??"");rename(p?.name??"");set(p?.settings??defaults);task.say("")}
  function save(){
    try{
      const item=checkedDevice({name,id:ref||Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"),settings:s})
      if(profiles.some(d=>d.id!==ref&&d.name.toLowerCase()===item.name.toLowerCase()))throw Error("Choose a unique device name.")
      update([...profiles.filter(d=>d.id!==ref),item])
      load(item);task.say("Device saved")
    }catch(e){task.say(String(e))}
  }
  const serial=s.protocol==="Serial"
  useEffect(()=>{invoke<string[]>("ports").then(list).catch(()=>list([]))},[])
  function field(key:keyof typeof s,label:string,choices?:string[]){
    const value=String(s[key])
    const update=(v:string)=>set({...s,[key]:typeof s[key]==="number"?Number(v):v})
    return <label>{label}{choices?<select value={value} onChange={e=>update(e.target.value)}>{choices.map(v=><option key={v}>{v}</option>)}</select>:
      <input type={key==="host"?"text":"number"} required list={key==="host"&&serial?"ports":undefined} value={value} onChange={e=>update(e.target.value)}/>}</label>
  }
  return <Panel task={task} title={"Device console"+(launch[2]?" · "+launch[2]:"")} close={close}>
    <div><select aria-label="Saved device" value={ref} onChange={e=>load(profiles.find(d=>d.id===e.target.value))}><option value="">New device</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
      <input placeholder="Device name" maxLength={80} value={name} onChange={e=>rename(e.target.value)}/>
      <button onClick={save}>{ref?"Update":"Save"}</button>
      {ref&&<button onClick={()=>{if(confirm("Delete this device profile?"))try{update(profiles.filter(p=>p.id!==ref));load()}catch(e){task.say(String(e))}}}>Delete</button>}</div>
    <form onSubmit={e=>{e.preventDefault();void task.run(async()=>{
      const id=await invoke<number>("open_console",{settings:s})
      const saved=profiles.find(p=>p.id===ref&&JSON.stringify(p.settings)===JSON.stringify(s))
      opened(id,(s.protocol==="GNS3"&&name?name+" · ":"")+s.protocol+" · "+s.host+(serial?"":":"+s.port),saved?.id)
    })}}>
    <div>{["Telnet","Raw TCP","Serial","GNS3"].map(protocol=><button type="button" key={protocol} aria-pressed={s.protocol===protocol}
      onClick={()=>set({...s,protocol,host:protocol==="Serial"?ports[0]||"COM1":serial?"127.0.0.1":s.host,port:protocol==="GNS3"?launch[1]??5000:23,crlf:protocol==="Telnet"||protocol==="GNS3"})}>{protocol}</button>)}</div>
    <datalist id="ports">{ports.map(p=><option key={p}>{p}</option>)}</datalist>
    {serial?<><div>{field("host","COM port")}{field("baud","Baud rate")}{field("bits","Data bits",["5","6","7","8"])}</div>
      <div>{field("stop","Stop bits",["1","2"])}{field("parity","Parity",["none","odd","even"])}{field("flow","Flow control",["none","hardware","software"])}</div></>:
      <><div>{field("host","Host")}{field("port",s.protocol==="GNS3"?"Node console port":"Port")}{field("timeout","Timeout (s)")}</div>
      {s.protocol==="GNS3"&&<>
        <div><button type="button" onClick={()=>task.run(async()=>{
          const data=await invoke<NodeLaunch[]|null>("project_nodes")
          if(data){search("");loadNodes(data);chooseNode(data[0])}
        })}>Open GNS3 project…</button>
        {nodes.length>0&&<select aria-label="Project node" onChange={e=>chooseNode(nodes[+e.target.value])} value={nodes.findIndex(n=>nodeName(n)===name&&n[1]===s.port)}>
          <option value="-1" disabled>Select node</option>{matches.map(({n,i})=><option key={i} value={i}>{nodeName(n)} · {n[1]}</option>)}</select>}</div>
        {nodes.length>0&&<div><input placeholder="Filter by node or port" value={filter} onChange={e=>search(e.target.value)}/><small>{matches.length} of {nodes.length}</small>
        <button type="button" onClick={saveLocalNodes}>Save matching local nodes</button></div>}
        <div><input readOnly aria-label="GNS3 Telnet command" value={command} onFocus={e=>e.target.select()}/>
        <button type="button" disabled={!command} onClick={()=>task.run(async()=>{await navigator.clipboard.writeText(command);task.say("Copied. Paste into GNS3’s custom Telnet console settings.")})}>Copy command</button></div>
        <p>Saved ports can change. Check the running node’s Telnet address before connecting.</p>
      </>}
      <p>Unencrypted connection. Use a trusted network and avoid sending passwords.</p>
      </>}
    {serial&&<>
      <div><button type="button" onClick={()=>task.run(async()=>{const found=await invoke<string[]>("ports");list(found);task.say(found.join(", ")||"No COM ports detected.")})}>Refresh ports</button>
      {[9600,57600,115200].map(baud=><button type="button" key={baud} onClick={()=>set({...s,baud,bits:8,stop:1,parity:"none",flow:"none"})}>{baud} 8N1</button>)}</div>
      <p>{ports.length?ports.join(" · "):"No ports detected. Connect the adapter and refresh."}</p>
    </>}
      <div><label><input type="checkbox" checked={s.crlf} onChange={()=>set({...s,crlf:!s.crlf})}/> Send CRLF on Enter</label>
      <label><input type="checkbox" checked={s.echo} onChange={()=>set({...s,echo:!s.echo})}/> Local echo</label></div>
    <button className="go">Connect</button></form>
  </Panel>
}

type Listing={path:string,entries:[string,boolean,number][]}
type Rule={mode:string,listen:number,host:string,port:number}
export function Workspace({title,id,endpoint,close}:Close & {title:string,id:number,endpoint:string}){
  const task=useTask()
  const [rule,set]=useState<Rule>({mode:"local",listen:8080,host:"127.0.0.1",port:80})
  const [rules,show]=useState<Rule[]>([])
  const tunnel=(action:string,r=rule)=>task.run(async()=>show(await invoke<Rule[]>("tunnels",{id,action,rule:r})))
  const [folder,list]=useState<Listing>({path:"",entries:[]})
  const [path,change]=useState("."),[name,pick]=useState(""),[newName,type]=useState("")
  const [mode,protocol]=useState("SFTP")
  const legacy=mode==="SCP",resumable=mode==="Resume SFTP"
  const full=(n:string)=>path.replace(/\/$/,"")+"/"+n
  function browse(action="list",target=path){
    if(action!=="list"&&action!=="mkdir"&&!window.confirm(action+" "+full(name)+(action==="rename"?" → "+newName:"")+"?"))return
    void task.run(async()=>{
      const result=await invoke<Listing>("directory",{id,path:target,action,name:action==="mkdir"?newName:name,newName})
      list(result);change(result.path);pick("");type("")
    })
  }
  const [progress,report]=useState<[number,number,boolean]>()
  const [stopping,stop]=useState(false)
  const status=(cancel=false)=>invoke<[number,number,boolean]|null>("transfer_status",{id,cancel})
  const meter=progress&&<div className="meter">
    <progress max={progress[1]||1} value={progress[1]?progress[0]:undefined}/>
    {progress[2]&&"Verifying SHA-256 · "}{progress[0].toLocaleString()} B {progress[1]>0&&" · "+Math.floor(progress[0]*100/progress[1])+"%"}
    <button disabled={stopping} onClick={()=>{stop(true);void status(true).catch(()=>stop(false))}}>{stopping?"Stopping…":"Cancel transfer"}</button></div>
  function transfer(upload:boolean){
    if(!name||name==="."||name===".."||/[\\/]/.test(name)){task.say("Enter a single filename.");return}
    if(upload&&legacy&&!window.confirm("SCP may overwrite "+full(name)+". Continue?"))return
    void task.run(async()=>{
      let live=true
      const timer=setInterval(()=>void status().then(v=>{if(live&&v)report(v)}).catch(()=>{}),120)
      let n:[number,string]|null
      try{n=await invoke<[number,string]|null>("transfer",{id,path:full(name),upload,legacy,resumable})}
      finally{live=false;clearInterval(timer);report(undefined);stop(false)}
      task.say(n===null?"Cancelled":(upload?"Uploaded ":"Downloaded ")+n[0].toLocaleString()+" bytes · Verified SHA-256 "+n[1])
    })
  }
  useEffect(()=>{if(title==="Files")browse();else void tunnel("list")},[])
  const current=folder.path===path
  const selected=current&&folder.entries.find(v=>v[0]===name)
  const dynamic=rule.mode==="dynamic"
  return <Panel dock={title==="Files"} extra={meter} title={title+" · "+endpoint} task={task} close={close}>
    {title==="Files"?<>
      <div><input aria-label="Remote directory" value={path} onChange={e=>change(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")browse()}}/>
        <button onClick={()=>browse("list",full(".."))}>Up</button><button onClick={()=>browse()}>Open / refresh</button></div>
      <div className="rows">{current&&folder.entries.map(([n,dir,size])=><button key={n} aria-pressed={name===n} onClick={()=>pick(n)} onDoubleClick={()=>{if(dir)browse("list",full(n))}}>
        {dir?<Folder/>:<File/>}<bdi>{n}</bdi><small className="last">{dir?"Folder":size.toLocaleString()+" B"}</small></button>)}
        {current&&!folder.entries.length&&"Empty folder"}</div>
      <div><input placeholder="Remote file or folder name" value={name} onChange={e=>pick(e.target.value)}/>
      <button disabled={!selected||!selected[1]} onClick={()=>browse("list",full(name))}>Open folder</button>
      <button disabled={!selected} onClick={()=>browse(selected&&selected[1]?"rmdir":"delete")}>Delete</button></div>
      <div><input placeholder="New name" value={newName} onChange={e=>type(e.target.value)}/>
        <button disabled={!newName||!current} onClick={()=>browse("mkdir")}>New folder</button><button disabled={!newName||!selected} onClick={()=>browse("rename")}>Rename</button></div>
      <div><select aria-label="Transfer protocol" value={mode} onChange={e=>protocol(e.target.value)}><option>SFTP</option><option>Resume SFTP</option><option>SCP</option></select>
        <button disabled={!name||!!selected&&selected[1]} onClick={()=>transfer(false)}>Download…</button>
        <button className="go" disabled={!name||!!selected&&selected[1]} onClick={()=>transfer(true)}>Upload…</button></div>
      <p>SHA-256 verification reads back each transfer. Uploads require remote read access.</p>
      <p>{resumable?"Start or continue with the same original filenames. Stopping keeps a .dendrihop.part file. Use only a trusted folder.":legacy?"SCP needs an absolute directory. Uploads can overwrite files. Limit 1 hour.":"Enter a new remote filename before uploading. Refresh to see changes."}</p>
    </>:<>
      <div><label>Forwarding<select value={rule.mode} onChange={e=>set({...rule,mode:e.target.value})}><option value="local">Local</option><option value="remote">Remote</option><option value="dynamic">Dynamic · SOCKS5</option></select></label>
        <label>Listen port<input type="number" value={rule.listen} onChange={e=>set({...rule,listen:+e.target.value})}/></label></div>
      {!dynamic&&<div><label>Destination host<input value={rule.host} onChange={e=>set({...rule,host:e.target.value})}/></label>
        <label>Destination port<input type="number" value={rule.port} onChange={e=>set({...rule,port:+e.target.value})}/></label></div>}
      <p>{rule.mode==="remote"?"Requests a loopback listener on the server. Server policy controls exposure.":"Listens on 127.0.0.1 on this PC."} Closing the session stops its tunnels.</p>
      <button className="go" onClick={()=>tunnel("start")}>Start tunnel</button>
      {rules.map(r=><div key={r.mode+r.listen}>{r.mode} · {r.listen} {r.mode!=="dynamic"&&" → "+r.host+":"+r.port}<button className="last" onClick={()=>tunnel("stop",r)}>Stop</button></div>)}
    </>}
  </Panel>
}
