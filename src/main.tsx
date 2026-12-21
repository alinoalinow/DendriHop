import React,{useEffect,useRef,useState} from "react"
import {lazy,Suspense} from "react"
const Automation=lazy(()=>import("./Automation"))
const Operations=lazy(()=>import("./Operations").then(m=>({default:m.Operations})))
import "./operations.css"
import {Device,Workspace,Launch} from "./Tools"
import {createRoot} from "react-dom/client"
import {invoke} from "@tauri-apps/api/core"
import {Workflow,Activity,ChevronDown,ChevronUp,Copy,FolderOpen,PanelLeft,Plus,Search,Settings2,SquareTerminal,Terminal,X} from "lucide-react"
import type {Tab} from "./terminal"
import {names,Prefs,Shell,themes} from "./appearance"
import {displayPaste} from "./security"
import "@xterm/xterm/css/xterm.css"
import "./style.css"
import {Connections,ProfileList} from "./Connections"
import {Saved,Remote} from "./profiles"
import "./connections.css"
import {Panes,Split,Shelf} from "./Panes"
import {Library,DeviceProfile,Layout,empty,decode,checkedLayout,storageKey} from "./layout"
import {LayoutGrid} from "lucide-react"

import "./refine.css"
import {QuickOpen} from "./QuickOpen"

const shells:Shell[]=["powershell","cmd"]
function Logo(){
  return <svg viewBox="0 0 42 36" width="32" fill="none" stroke="currentColor" strokeWidth="3.6"><path d="M5 6l12 12L5 30M17 18h8L35 6M22 30h16"/><circle cx="35" cy="6" r="2.6"/></svg>
}
function App(){
  const [device,openDevice]=useState<Launch>()
  const [tool,openTool]=useState<"Files"|"Tunnels">()
  useEffect(()=>{invoke<Launch|null>("gns3").then(x=>{if(x)openDevice(x)}).catch(e=>warn(String(e)))},[])
  const [prefs,setPrefs]=useState<Prefs>()
  const [tabs,setTabs]=useState<Tab[]>([])
  const [active,select]=useState<Tab>()
  const [list,setList]=useState<Saved[]>([])
  const [editing,edit]=useState<Saved>()
  const [revision,reset]=useState(0)
  const [quick,setQuick]=useState(false)
  const [automation,setAutomation]=useState(false)
  const [ops,setOps]=useState(false)
  const [locked,lock]=useState(false)
  const [details,inspect]=useState(false)
  const reload=()=>invoke<Saved[]>("profiles").then(setList)
  useEffect(()=>{reload().catch(e=>warn(String(e)))},[])
  function editor(saved?:Saved){
    if(locked)return
    edit(saved)
    reset(n=>n+1)
    select(undefined)
    showSettings(false)
    showSearch(false)
  }
  const [review,setReview]=useState<{tab:Tab,text:string}>()
  const [error,warn]=useState("")
  const [settings,showSettings]=useState(false)
  const [sidebar,showSidebar]=useState(true)
  const [search,showSearch]=useState(false)
  const [query,find]=useState("")
  const [missing,noMatch]=useState(false)
  const [,redraw]=useState(0)
  const [library,setLibrary]=useState<Library>(empty)
  const [shelf,openShelf]=useState(false)
  const [preset,presetDevice]=useState<DeviceProfile>()
  const [pair,pairUp]=useState<Tab[]>([])
  const [vertical,stack]=useState(false)
  const [ratio,resize]=useState(50)
  const [pending,queue]=useState<{layout:Layout,opened:(Tab|undefined)[]}>()
  const isolated=useRef(true)
  const keyName=useRef(storageKey)
  const previous=useRef<string|null>(null)
  const splitting=!!active&&pair.includes(active)
  function persist(data:Library){
    const encoded=JSON.stringify(data)
    const clean=decode(encoded)
    if(!isolated.current){
      if(localStorage.getItem(keyName.current)!==previous.current)throw Error("Library changed in another window. Reopen DendriHop to reload it.")
      localStorage.setItem(keyName.current,encoded)
      previous.current=encoded
    }
    setLibrary(clean)
  }
  function saveLayout(name:string){
    const live=tabs.filter(t=>!t.ended)
    if(!live.length)throw Error("Open a session first.")
    const snapshot=checkedLayout({name,slots:live.map(t=>({shell:t.shell,ref:t.deviceId??t.remote?.profile.id??undefined})),
      active:Math.max(0,live.indexOf(active!)),pair:splitting&&pair.every(t=>live.includes(t))?pair.map(t=>live.indexOf(t)):[],vertical,ratio})
    persist({...library,layouts:[snapshot,...library.layouts.filter(l=>l.name!==name)]})
  }
  function arrange(layout:Layout,opened:(Tab|undefined)[]){
    const panes=layout.pair.map(i=>opened[i])
    if(panes.length===2&&panes[0]&&panes[1]){
      pairUp([panes[0],panes[1]]);stack(layout.vertical);resize(layout.ratio)
    }else pairUp([])
    if(opened[layout.active])select(opened[layout.active])
    queue(opened.includes(undefined)?{layout,opened}:undefined)
  }
  async function restore(layout:Layout){
    if(tabs.length+layout.slots.length>8)throw Error("Close some tabs first. The session limit is eight.")
    if(layout.slots.some(s=>s.shell==="console"&&!library.devices.some(d=>d.id===s.ref)||s.shell==="ssh"&&!list.some(d=>d.profile.id===s.ref)))throw Error("A referenced profile has been deleted.")
    const opened=layout.slots.map(():Tab|undefined=>undefined)
    try{
      for(const [i,s] of layout.slots.entries())if(s.shell==="cmd"||s.shell==="powershell"){
        const id=await invoke<number>("launch",{shell:s.shell,cols:90,rows:30})
        opened[i]=await add(id,s.shell)
      }
    }catch(e){
      await Promise.all(opened.map(t=>t?.dispose()))
      setTabs(old=>old.filter(t=>!opened.includes(t)))
      select(active)
      throw Error("Restoration stopped. Newly opened shells were closed. "+String(e))
    }
    arrange(layout,opened);showSidebar(true)
  }
  function resume(i:number){
    const slot=pending!.layout.slots[i]
    if(slot.shell==="ssh")editor(list.find(x=>x.profile.id===slot.ref))
    else{presetDevice(library.devices.find(d=>d.id===slot.ref));openDevice([])}
  }
  async function split(v:boolean,other?:Tab){
    if(!active)return
    if(active===other){pairUp([]);active.term.focus();return}
    if(!other)other=await launch("powershell")
    if(other){pairUp([active,other]);stack(v);resize(50);select(active);active.term.focus()}
  }
  const dialog=useRef<HTMLDialogElement>(null)
  const refresh=()=>redraw(n=>n+1)
  useEffect(()=>{invoke<Prefs>("appearance",{change:null}).then(p=>{
    setPrefs(p)
    return invoke<boolean>("smoke_mode").then(async enabled=>{
      const phase=enabled?await invoke<string|null>("restart_phase"):null
      isolated.current=enabled&&!phase
      if(phase)keyName.current=storageKey+".restart-test"
      if(!isolated.current){
        if(phase==="restart-write")localStorage.removeItem(keyName.current)
        const raw=localStorage.getItem(keyName.current)
        setLibrary(decode(raw))
        previous.current=raw
      }
      if(enabled)void import("./smoke").then(m=>m.runSmokeTest(p,phase))
    })
  }).catch(e=>warn(String(e)))},[])
  const idle=!tabs.length&&!ops&&!automation&&!device
  useEffect(()=>{void invoke("memory_mode",{idle})},[idle])
  useEffect(()=>{if(prefs)requestAnimationFrame(()=>requestAnimationFrame(()=>void invoke("ui_ready")))},[!!prefs])
  useEffect(()=>{inspect(false);noMatch(false);document.querySelector(".tabs .selected")?.scrollIntoView({block:"nearest",inline:"nearest"})},[active])
  useEffect(()=>{if(review)dialog.current?.showModal()},[review])
  function save(change:Prefs){
    setPrefs(change)
    invoke("appearance",{change}).catch(e=>warn(String(e)))
  }
  async function add(id:number,shell:Shell|"ssh"|"console",remote?:Remote,label?:string,deviceId?:string){
    let tab:Tab
    try{
      const {Tab}=await import("./terminal")
      tab=new Tab(id,shell,warn,(tab,text)=>setReview({tab,text}),refresh,remote,label)
    }catch(e){
      await invoke("finish",{id}).catch(()=>{})
      throw Error("Could not open terminal. "+String(e))
    }
    tab.deviceId=deviceId
    setTabs(old=>[...old,tab])
    select(tab)
    showSearch(false)
    inspect(false)
    warn("")
    const ref=deviceId??remote?.profile.id
    if(pending&&ref){
      const i=pending.layout.slots.findIndex((s,i)=>s.shell===shell&&s.ref===ref&&!pending.opened[i])
      if(i>=0)arrange(pending.layout,pending.opened.map((t,j)=>i===j?tab:t))
    }
    return tab
  }
  async function launch(shell:Shell){
    if(!prefs)return
    try{
      const id=await invoke<number>("launch",{shell,cols:90,rows:30})
      return await add(id,shell)
    }catch(e){warn(String(e))}
  }
  function close(tab:Tab){
    if(!tab.ended && !window.confirm("Close this session and its associated tunnels or processes?"))return
    const next=tabs.filter(t=>t!==tab)
    if(pair.includes(tab))pairUp([])
    if(pending?.opened.includes(tab))queue(undefined)
    if(active===tab){
      if(next.length)select(pair.includes(tab)?pair.find(t=>t!==tab):next.at(-1))
      else editor()
    }
    tab.dispose()
    setTabs(next)
    showSearch(false)
  }
  async function serialControl(sendBreak:boolean){
    if(!active||sendBreak&&!confirm("Send a 250 ms break? This can interrupt the connected device."))return
    try{
      const signals=await invoke<string[]>("serial_control",{id:active.id,sendBreak})
      window.alert(active.endpoint+" · "+signals.join(" · "))
    }catch(e){warn(String(e))}
  }
  function copy(){
    if(!active?.term.hasSelection())return warn("Select terminal text to copy.")
    navigator.clipboard.writeText(active.term.getSelection()).catch(()=>warn("Clipboard access denied."))
  }
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(document.querySelector("dialog[open]")||review||locked||device||tool||shelf)return
      if(e.key==="Escape"){showSearch(false);showSettings(false);active?.term.focus()}
      if(!e.ctrlKey || !e.shiftKey)return
      if(e.code==="KeyP")setQuick(true)
      else if(e.code==="KeyT"){
        if(active?.remote) editor(list.find(s=>s.profile.id===active.remote?.profile.id)??{profile:{...active.remote.profile,id:null},stored:false})
        else if(active?.shell==="console"){presetDevice(library.devices.find(d=>d.id===active.deviceId));openDevice([])}
        else void launch(active?.shell==="cmd"?"cmd":"powershell")
      }
      else if(e.code==="KeyF" && active)showSearch(true)
      else if(e.code==="KeyW" && active)close(active)
      else if(e.code==="KeyC" && active)copy()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener("keydown",key,true)
    return ()=>window.removeEventListener("keydown",key,true)
  })
  function lookup(previous=false){
    if(active && query)noMatch(!(previous?active.search.findPrevious(query):active.search.findNext(query)))
  }
  const launcher=(shell:Shell)=><button key={shell} disabled={!prefs} onClick={()=>launch(shell)}>
    {shell==="cmd"?<SquareTerminal/>:<Terminal/>}{names[shell]}<Plus className="last"/></button>
  return <main>
    <header inert={locked}><Logo/><strong>DendriHop</strong><small>1.1.0</small>
      {active&&<Split active={active} tabs={tabs} split={splitting} change={split}/>}
      <button className="last quickButton" disabled={!prefs} title="Quick open · Ctrl+Shift+P" aria-label="Quick open" onClick={()=>setQuick(true)}><Search/><span>Quick open</span><kbd>Ctrl ⇧ P</kbd></button>
      <button disabled={!prefs} title="Automation" onClick={()=>setAutomation(true)}><Workflow/><span>Automation</span></button>
      <button disabled={!prefs} title="Operations" onClick={()=>setOps(true)}><Activity/><span>Operations</span></button>
      <button disabled={!prefs} onClick={()=>openShelf(true)} title="Workspaces"><LayoutGrid/><span>Workspaces</span></button>
      <button title="Toggle sidebar" onClick={()=>showSidebar(!sidebar)}><PanelLeft/></button>
      <button title="Appearance" onClick={()=>showSettings(!settings)}><Settings2/></button>
    </header>
    <section>
      {sidebar && <aside inert={locked} style={{width:prefs?.width??240}}>
        <button disabled={!prefs} onClick={()=>openDevice([])}><SquareTerminal/>Device console<Plus className="last"/></button>
        {pending&&<><h4>Review connections</h4>{pending.layout.slots.map((s,i)=>!pending.opened[i]&&<button className="pending" key={i} onClick={()=>resume(i)}>
          {s.shell==="ssh"?list.find(l=>l.profile.id===s.ref)?.profile.name:library.devices.find(d=>d.id===s.ref)?.name} · Review</button>)}
          <button onClick={()=>queue(undefined)}>Dismiss</button></>}
        {library.devices.length>0&&<><h4>Saved devices</h4>{library.devices.map(d=><button className="profile" key={d.id} onClick={()=>{presetDevice(d);openDevice([])}}><SquareTerminal/><span>{d.name}<small>{d.settings.protocol} · {d.settings.host}</small></span></button>)}</>}
        <ProfileList list={list} edit={editor} selected={active?undefined:editing?.profile.id}/>
        <h4><FolderOpen/>Local profiles</h4>{shells.map(launcher)}
        <h4>Sessions <span className="count">{tabs.length} / 8</span></h4>
        {!tabs.length&&<p className="emptySessions">No open sessions</p>}
        {tabs.map(t=><button key={t.id} className={t===active?"on":""} title={t.endpoint} onClick={()=>select(t)}><i className={t.ended?"off":""}/>{t.title} {t.id}</button>)}
        {prefs && <div tabIndex={0} aria-valuemin={180} aria-valuemax={360} aria-valuenow={prefs.width} aria-orientation="vertical" onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();save({...prefs,width:Math.max(180,Math.min(360,prefs.width+(e.key==="ArrowRight"?10:-10)))})}}} role="separator" aria-label="Resize sidebar" className="grip" onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))setPrefs({...prefs,width:Math.max(180,Math.min(360,Math.round(e.clientX)))})}}
          onPointerUp={()=>save(prefs)}/>}
      </aside>}
      <article style={{background:active&&prefs?themes[active.remote?.profile.palette||prefs.palette].background:undefined}}>
        <nav className={tabs.length?"":"emptyTabs"} inert={locked}><div className="tabs">{tabs.map(t=><div key={t.id} className={t===active?"selected":""}>
          <button title={t.endpoint} onClick={()=>select(t)}><Terminal/>{t.title} {t.id}</button>
          <button title="Close session" onClick={()=>close(t)}><X/></button></div>)}</div>
          <button title="New SSH connection" disabled={!prefs} onClick={()=>editor()}><Plus/></button>
          {active?.label?.startsWith("Serial · ")&&!active.ended&&<><button onClick={()=>serialControl(false)}>Signals</button><button onClick={()=>serialControl(true)}>Send break</button></>}
          {active?.remote && !active.ended && <><button onClick={()=>openTool("Files")}>Files</button><button onClick={()=>openTool("Tunnels")}>Tunnels</button></>}
          {active?.remote && <button onClick={()=>inspect(!details)}>SSH details</button>}
          {active && <><button className="last" title="Copy selection · Ctrl+Shift+C" onClick={copy}><Copy/></button>
          <button title="Find · Ctrl+Shift+F" onClick={()=>showSearch(!search)}><Search/></button></>}
        </nav>
        {error && <div role="alert">{error}<button onClick={()=>warn("")}><X/></button></div>}
        {search && active && <div className="find"><input autoFocus placeholder="Find in terminal" value={query} onChange={e=>{find(e.target.value);noMatch(false)}} onKeyDown={e=>{if(e.key==="Enter")lookup(e.shiftKey)}}/>
          {missing && "No match"}<button title="Previous" onClick={()=>lookup(true)}><ChevronUp/></button>
          <button title="Next" onClick={()=>lookup()}><ChevronDown/></button>
          <button title="Close search" onClick={()=>{showSearch(false);active.term.focus()}}><X/></button></div>}
        {!active && prefs && <Connections list={list} key={revision} saved={editing} lock={lock} refresh={reload}
          close={tabs.length?()=>select(tabs.at(-1)):undefined}
          opened={(result,profile)=>void add(result.id,"ssh",{profile,details:result.details}).catch(e=>warn(String(e)))}/>}
        {details && active?.remote && <div className="details"><b>{active.endpoint}</b>
          <code>{active.remote.details.fingerprint}</code>
          <p>{active.remote.details.key} · {active.remote.details.kex} · {active.remote.details.cipher}</p>
          <button onClick={()=>inspect(false)}>Close</button></div>}
        {active&&prefs&&<Panes current={active} tabs={splitting?pair:[active]} focus={select} vertical={vertical} ratio={ratio} resize={n=>resize(Math.min(80,Math.max(20,n)))} prefs={prefs}/>}
        {settings && prefs && <div className="settings"><b>Terminal appearance</b>
          <button title="Close settings" onClick={()=>showSettings(false)}><X/></button>
          <label>Font<select value={prefs.font} onChange={e=>save({...prefs,font:e.target.value})}>{["Consolas","Cascadia Mono","Courier New"].map(f=><option key={f}>{f}</option>)}</select></label>
          <label>Size · {prefs.size}px<input type="range" min="10" max="26" value={prefs.size} onChange={e=>save({...prefs,size:+e.target.value})}/></label>
          <label>Palette<select value={prefs.palette} onChange={e=>save({...prefs,palette:e.target.value as Prefs["palette"]})}>{Object.keys(themes).map(f=><option key={f}>{f}</option>)}</select></label></div>}
      </article>
    </section>
    <footer><i className={active?.ended?"off":""}/>{active?(active.ended?"Exited · ":"")+active.endpoint:"Ready"}<span className="last">{active && active.term.cols+" × "+active.term.rows}</span>{active?.remote?"SSH-2":active?.label?"Unencrypted":"Windows"}</footer>
    {shelf&&<Shelf layouts={library.layouts} close={()=>openShelf(false)} restore={restore} save={saveLayout} remove={name=>persist({...library,layouts:library.layouts.filter(l=>l.name!==name)})}/>}
    {prefs && device && <Device launch={device} profiles={library.devices} update={devices=>persist({...library,devices})} initial={preset} close={()=>{openDevice(undefined);presetDevice(undefined)}} opened={(id,label,ref)=>{openDevice(undefined);presetDevice(undefined);void add(id,"console",undefined,label,ref).catch(e=>warn(String(e)))}}/>}
    {automation&&<Suspense fallback={null}><Automation tabs={tabs.filter(t=>t.remote&&!t.ended)} close={()=>setAutomation(false)}/></Suspense>}
    {quick&&<QuickOpen close={()=>setQuick(false)} items={[
      {label:"New SSH connection",kind:"Action",open:()=>editor()},
      {label:"Device console",kind:"Action",open:()=>openDevice([])},
      ...shells.map(s=>({label:names[s],kind:"Local shell",open:()=>void launch(s)})),
      {label:"Operations",kind:"Action",open:()=>setOps(true)},
      {label:"Automation",kind:"Action",open:()=>setAutomation(true)},
      {label:"Workspaces",kind:"Action",open:()=>openShelf(true)},
      ...tabs.map(t=>({label:t.title+" · "+t.id,kind:t.ended?"Exited":"Session",open:()=>select(t)})),
      ...list.map(s=>({label:s.profile.name+" · "+s.profile.host,kind:"SSH profile",open:()=>editor(s)})),
      ...library.devices.map(d=>({label:d.name,kind:"Device",open:()=>{presetDevice(d);openDevice([])}}))
    ]}/>}
    {ops&&<Suspense fallback={null}><Operations tabs={tabs.filter(t=>t.remote&&!t.ended)} close={()=>setOps(false)} terminal={(id,label)=>{setOps(false);void add(id,"console",undefined,label).catch(e=>warn(String(e)))}}/></Suspense>}
    {tool && active && <Workspace id={active.id} title={tool} endpoint={active.endpoint} close={()=>openTool(undefined)}/>}
    {review && <dialog ref={dialog} onCancel={()=>setReview(undefined)}><h3>Review paste into {review.tab.endpoint} {review.tab.id}</h3>
      <p>Line breaks can execute commands. Control characters are shown escaped.</p>
      <pre>{displayPaste(review.text)}</pre><button autoFocus onClick={()=>setReview(undefined)}>Cancel</button>
      <button disabled={review.tab.ended} onClick={()=>{review.tab.term.paste(review.text);setReview(undefined)}}>Paste original text</button></dialog>}
  </main>
}
createRoot(document.getElementById("root")!).render(<App/>)
