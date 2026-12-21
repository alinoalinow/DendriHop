import React,{useEffect,useRef,useState} from "react"
import {lazy,Suspense} from "react"
const Automation=lazy(()=>import("./Automation"))
const Operations=lazy(()=>import("./Operations").then(m=>({default:m.Operations})))
import "./operations.css"
import "./tools.css"
import type {Launch} from "./Tools"
const Device=lazy(()=>import("./Tools").then(m=>({default:m.Device})))
const Workspace=lazy(()=>import("./Tools").then(m=>({default:m.Workspace})))
import {createRoot} from "react-dom/client"
import {invoke} from "@tauri-apps/api/core"
import {Workflow,Activity,ChevronDown,ChevronUp,Copy,PanelLeft,Plus,Search,Settings2,SquareTerminal,Terminal,X} from "lucide-react"
import type {Tab} from "./terminal"
import {names,Prefs,Shell,themes} from "./appearance"
import {displayPaste} from "./security"
import "@xterm/xterm/css/xterm.css"
import "./style.css"
import {ProfileList} from "./ProfileList"
const Connections=lazy(()=>import("./Connections").then(m=>({default:m.Connections})))
import {Saved,Remote} from "./profiles"
import "./connections.css"
import {Panes,Split,Shelf} from "./Panes"
import {Library,DeviceProfile,Layout,empty,decode,checkedLayout,storageKey} from "./layout"
import {Home,Customize} from "./Home"
import {commands,decodeDesk,sessionGroups,sessionIndex,move,remember,defaults} from "./desk"
import {LayoutGrid,House,Server,Cable,Star} from "lucide-react"

import "./refine.css"
import "./desk.css"
import {pushNotice,type Notice} from "./infrastructure"
import {QuickOpen} from "./QuickOpen"

const shells:Shell[]=["powershell","cmd"]
function Logo(){
  return <svg viewBox="0 0 42 36" width="32" fill="none" stroke="currentColor" strokeWidth="3.6"><path d="M5 6l12 12L5 30M17 18h8L35 6M22 30h16"/><circle cx="35" cy="6" r="2.6"/></svg>
}
function App(){
  const [desk,setDesk]=useState(defaults)
  const [home,go]=useState(true)
  const [files,dock]=useState<Tab>()
  const [scripts,script]=useState(false)
  const [history,record]=useState<string[]>([])
  const drag=useRef<Tab|undefined>(undefined)
  const [dragging,mark]=useState(false)
  const [device,openDevice]=useState<Launch>()
  const [tool,openTool]=useState<"Tunnels">()
  useEffect(()=>{invoke<Launch|null>("gns3").then(x=>{if(x)openDevice(x)}).catch(e=>warn(String(e)))},[])
  const [prefs,setPrefs]=useState<Prefs>()
  const [tabs,setTabs]=useState<Tab[]>([])
  const [active,select]=useState<Tab>()
  const [list,setList]=useState<Saved[]>([])
  const [editing,edit]=useState<Saved>()
  const [revision,reset]=useState(0)
  const [initialSearch,prefill]=useState("")
  const [quick,setQuick]=useState(false)
  const [journal,openJournal]=useState(false)
  const [automation,setAutomation]=useState(false)
  const [notes,setNotes]=useState<Notice[]>([])
  const [health,showHealth]=useState(false)
  function notify(message:string){setNotes(old=>pushNotice(old,message))}
  const [startNetwork,networkPage]=useState(false)
  useEffect(()=>{if(!startNetwork)showHealth(false)},[startNetwork])
  const [ops,setOps]=useState(false)
  const [locked,lock]=useState(false)
  const [details,inspect]=useState(false)
  const reload=()=>invoke<Saved[]>("profiles").then(setList)
  useEffect(()=>{reload().catch(e=>warn(String(e)))},[])
  function editor(saved?:Saved){
    if(locked)return
    go(false)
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
  const [wanted,want]=useState("")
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
    const snapshot=checkedLayout({name,slots:live.map(t=>({shell:t.shell,alias:t.alias.trim(),group:t.customGroup.trim(),pinned:t.pinned,ref:t.deviceId??t.remote?.profile.id??undefined})),
      active:Math.max(0,live.indexOf(active!)),pair:splitting&&pair.every(t=>live.includes(t))?pair.map(t=>live.indexOf(t)):[],vertical,ratio})
    persist({...library,layouts:[snapshot,...library.layouts.filter(l=>l.name!==name)]})
  }
  function arrange(layout:Layout,opened:(Tab|undefined)[]){
    opened.forEach((tab,i)=>{
      if(!tab||pending?.opened.includes(tab))return
      const slot=layout.slots[i]
      tab.alias=slot.alias??""
      tab.customGroup=slot.group??""
      tab.pinned=!!slot.pinned
      tab.describe()
    })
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
      isolated.current=enabled&&(!phase||phase==="sustained")
      if(phase)keyName.current=storageKey+".restart-test"
      if(!isolated.current){
        if(phase==="restart-write")localStorage.removeItem(keyName.current)
        if(!phase){
          const ui=decodeDesk(localStorage.getItem("desk.1"))
          setDesk(ui);go(!ui.startSSH)
        }
        const raw=localStorage.getItem(keyName.current)
        setLibrary(decode(raw))
        previous.current=raw
      }
      if(enabled)void import("./smoke").then(m=>m.runSmokeTest(p,phase))
    })
  }).catch(e=>warn(String(e)))},[])
  const idle=!active&&!ops&&!automation&&!device&&!files
  useEffect(()=>{
    const sync=()=>void invoke("memory_mode",{idle:idle||document.hidden})
    sync()
    document.addEventListener("visibilitychange",sync)
    return ()=>document.removeEventListener("visibilitychange",sync)
  },[idle])
  useEffect(()=>{if(prefs)requestAnimationFrame(()=>requestAnimationFrame(()=>void invoke("ui_ready")))},[!!prefs])
  useEffect(()=>{inspect(false);noMatch(false);document.querySelector(".tabs .selected")?.scrollIntoView({block:"nearest",inline:"nearest"})},[active])
  useEffect(()=>{if(review)dialog.current?.showModal()},[review])
  const latest=useRef(desk)
  latest.current=desk
  function update(d:typeof desk){
    if(!d.copyHistory)record([])
    if(d.reader!==desk.reader||d.contrast!==desk.contrast||d.spacing!==desk.spacing||d.blink!==desk.blink||d.cursor!==desk.cursor)
      tabs.forEach(t=>t.configure(d))
    setDesk(d)
    if(!isolated.current)try{localStorage.setItem("desk.1",JSON.stringify(d))}catch{warn("Could not save interface preferences.")}
  }
  function save(change:Prefs){
    setPrefs(change)
    invoke("appearance",{change}).catch(e=>warn(String(e)))
  }
  async function add(id:number,shell:Shell|"ssh"|"console",remote?:Remote,label?:string,deviceId?:string){
    let tab:Tab
    try{
      const {Tab}=await import("./terminal")
      tab=new Tab(id,shell,warn,(tab,text)=>setReview({tab,text}),refresh,remote,label)
      tab.configure(latest.current)
      tab.reviewAll=()=>latest.current.reviewPaste
    }catch(e){
      await invoke("finish",{id}).catch(()=>{})
      throw Error("Could not open terminal. "+String(e))
    }
    tab.deviceId=deviceId
    const source=(remote?"SSH":label?"Console":"Shell")+" #"+id
    notify(source+" opened")
    tab.onEnd=()=>notify(source+" ended")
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
    if(files===tab)return warn("Close the file panel before closing its SSH session.")
    if(!tab.ended && !window.confirm("Close this session and its associated tunnels or processes?"))return
    const next=tabs.filter(t=>t!==tab)
    if(pair.includes(tab))pairUp([])
    if(pending?.opened.includes(tab))queue(undefined)
    if(active===tab){
      if(next.length)select(pair.includes(tab)?pair.find(t=>t!==tab):next.at(-1))
      else {select(undefined);go(true)}
    }
    if(!tab.ended)tab.onEnd=()=>notify("Session #"+tab.id+" closed")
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
      if(document.querySelector("dialog:modal")||settings||quick||automation||ops||review||locked||device||tool||shelf)return
      if(e.key==="Escape"){showSearch(false);showSettings(false);active?.term.focus()}
      if(!e.ctrlKey || !e.shiftKey||e.isComposing||e.altKey||e.metaKey)return
      const index=sessionIndex(e.code,active?tabs.indexOf(active):-1,tabs.length)
      if(index>=0 && (active||home)){
        e.preventDefault();e.stopPropagation()
        select(tabs[index]);tabs[index].term.focus()
        return
      }
      const cmd=commands.find(c=>"Key"+desk[c]===e.code)
      if(!cmd||e.altKey||e.isComposing)return
      if(e.repeat){e.preventDefault();e.stopPropagation();return}
      if(cmd==="quick")setQuick(true)
      else if(cmd==="newTab"){
        if(active?.remote) editor(list.find(s=>s.profile.id===active.remote?.profile.id)??{profile:{...active.remote.profile,id:null},stored:false})
        else if(active?.shell==="console"){presetDevice(library.devices.find(d=>d.id===active.deviceId));openDevice([])}
        else void launch(active?.shell==="cmd"?"cmd":"powershell")
      }
      else if(cmd==="find" && active)showSearch(true)
      else if(cmd==="close" && active)close(active)
      else if(cmd==="copy" && active)copy()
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
  function dashboard(){go(true);select(undefined);showSearch(false)}
  function snippets(){script(true);setAutomation(true)}
  const actions=[()=>editor(),()=>launch("powershell"),()=>launch("cmd"),()=>openDevice([]),()=>openShelf(true),()=>setOps(true),snippets,()=>setAutomation(true),()=>showSettings(true),()=>{prefill("Device");setQuick(true)},()=>{prefill("SSH profile");setQuick(true)}]
  function stopDrag(){drag.current=undefined;mark(false)}
  function drop(e:React.DragEvent){
    e.preventDefault()
    const source=drag.current
    stopDrag()
    if(!source||locked||!tabs.includes(source))return
    const node=(e.target as Element).closest<HTMLElement>("[data-tab]")
    const target=tabs.find(t=>t.id===Number(node?.dataset.tab))
    if(!target||target===source||!node)return
    if(node.classList.contains("pane")){
      if(target.ended||source.ended)return
      const r=node.getBoundingClientRect()
      const x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height
      const v=Math.abs(y-.5)>Math.abs(x-.5)
      pairUp((v?y:x)<.5?[source,target]:[target,source]);stack(v);resize(50);select(source)
    }else setTabs(move(tabs,tabs.indexOf(source),tabs.indexOf(target)))
  }
  return <main className={[desk.light?"light":"",desk.compact?"dense":"",dragging?"dragging":""].join(" ")} onDragOver={e=>e.preventDefault()} onDrop={drop}>
    <header inert={locked}><Logo/><strong>DendriHop</strong><small>1.9.0</small>
      <button title="Home" aria-label="Home" className={!active&&home?"on":""} onClick={dashboard}><House/><span>Home</span></button>
      {active&&<Split active={active} tabs={tabs} split={splitting} change={split}/>}
      <button className="last quickButton" disabled={!prefs} title={"Quick open · Ctrl+Shift+"+desk.quick} aria-label="Quick open" onClick={()=>setQuick(true)}><Search/><span>Quick open</span><kbd>Ctrl ⇧ {desk.quick}</kbd></button>
      <button disabled={!prefs} title="Automation" onClick={()=>setAutomation(true)}><Workflow/><span>Automation</span></button>
      <button disabled={!prefs} title="Operations" onClick={()=>setOps(true)}><Activity/><span>Operations</span></button>
      <button disabled={!prefs} onClick={()=>openShelf(true)} title="Workspaces"><LayoutGrid/><span>Workspaces</span></button>
      <button aria-label="Toggle sidebar" aria-expanded={sidebar} title="Toggle sidebar" onClick={()=>showSidebar(!sidebar)}><PanelLeft/></button>
      <button title="Settings" aria-label="Settings" onClick={()=>showSettings(!settings)}><Settings2/></button>
    </header>
    <section className={files?"withFiles":""}>
      {sidebar && <aside inert={locked} style={{width:prefs?.width??240}}>
        <button disabled={!prefs} onClick={()=>openDevice([])}><SquareTerminal/>Device console<Plus className="last"/></button>
        {pending&&<><h4>Review connections</h4>{pending.layout.slots.map((s,i)=>!pending.opened[i]&&<button className="pending" key={i} onClick={()=>resume(i)}>
          {s.shell==="ssh"?list.find(l=>l.profile.id===s.ref)?.profile.name:library.devices.find(d=>d.id===s.ref)?.name} · Review</button>)}
          <button onClick={()=>queue(undefined)}>Dismiss</button></>}
        {library.devices.length>0&&<details open><summary>Saved devices · {library.devices.length}</summary>{library.devices.map(d=><button className="profile" key={d.id} onClick={()=>{presetDevice(d);openDevice([])}}><SquareTerminal/>{tabs.some(t=>t.deviceId===d.id&&!t.ended)&&<i title="Open session"/>}<span>{d.name}<small>{d.settings.protocol} · {d.settings.host}</small></span></button>)}</details>}
        <details open><summary>SSH connections · {list.length}</summary>
        <ProfileList online={new Set(tabs.flatMap(t=>!t.ended&&t.remote?.profile.id?[t.remote.profile.id]:[]))} list={list} edit={editor} selected={active?undefined:editing?.profile.id}/>
        </details><details open><summary>Local shells</summary>{shells.map(launcher)}</details>
        <details open><summary>Sessions · {tabs.length} / 8</summary>
        {!tabs.length&&<p className="emptySessions">No open sessions</p>}
        {sessionGroups([...tabs].sort((a,b)=>Number(b.pinned)-Number(a.pinned))).map(([name,items])=><details className="sessionGroup" open key={name}>
          <summary>{name} · {items.length}</summary>
          {items.map(t=><button key={t.id} aria-current={t===active} className={t===active?"on":""} title={t.endpoint} onClick={()=>{select(t);t.term.focus()}}><i className={t.ended?"off":""}/>{t.pinned&&<Star/>}{t.title} {t.id}<kbd className="last">{tabs.indexOf(t)+1}</kbd></button>)}
        </details>)}
        </details>{prefs && <div tabIndex={0} aria-valuemin={180} aria-valuemax={360} aria-valuenow={prefs.width} aria-orientation="vertical" onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();save({...prefs,width:Math.max(180,Math.min(360,prefs.width+(e.key==="ArrowRight"?10:-10)))})}}} role="separator" aria-label="Resize sidebar" className="grip" onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))setPrefs({...prefs,width:Math.max(180,Math.min(360,Math.round(e.clientX)))})}}
          onPointerUp={()=>save(prefs)}/>}
      </aside>}
      <article style={{background:active&&prefs?themes[active.palette||active.remote?.profile.palette||prefs.palette].background:undefined}}>
        <nav className={tabs.length?"":"emptyTabs"} inert={locked}><div className="tabs">{tabs.map((t,index)=>{
          const Icon=({Server,Device:Cable,Star} as Record<string,typeof Terminal>)[t.symbol]??Terminal
          return <div key={t.id} data-tab={t.id} draggable onDragStart={e=>{drag.current=t;mark(true);e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("application/x-dendrihop-tab",String(t.id))}} onDragEnd={stopDrag}
          onKeyDown={e=>{if(e.altKey&&e.shiftKey&&["ArrowRight","ArrowLeft"].includes(e.key)){e.preventDefault();setTabs(move(tabs,index,index+(e.key==="ArrowRight"?1:-1)))}}}
          className={t===active?"selected":""}>
          <button aria-current={t===active} aria-keyshortcuts={"Control+Shift+"+(index+1)} title={t.endpoint+" · Drag to reorder or split · Alt+Shift+Arrow to move"} onClick={()=>select(t)}>{t.pinned?<Star/>:<Icon/>}{t.title} {t.id}</button>
          <button title="Close session" aria-label={"Close "+t.title+" "+t.id} onClick={()=>close(t)}><X/></button></div>})}</div>
          <button title="New SSH connection" disabled={!prefs} onClick={()=>editor()}><Plus/></button>
          {active?.label?.startsWith("Serial · ")&&!active.ended&&<><button onClick={()=>serialControl(false)}>Signals</button><button onClick={()=>serialControl(true)}>Send break</button></>}
          {active?.remote && !active.ended && <><button disabled={!!files} onClick={()=>dock(active)}>Files</button><button onClick={()=>openTool("Tunnels")}>Tunnels</button></>}
          {active?.remote && <button onClick={()=>inspect(!details)}>SSH details</button>}
          {active && <><button className="last" title={"Copy selection · Ctrl+Shift+"+desk.copy} onClick={copy}><Copy/></button>
          <button title={"Find · Ctrl+Shift+"+desk.find} onClick={()=>showSearch(!search)}><Search/></button></>}
        </nav>
        {error && <div role="alert">{error}<button aria-label="Dismiss error" onClick={()=>warn("")}><X/></button></div>}
        {search && active && <div className="find"><input autoFocus aria-label="Find in terminal" placeholder="Find in terminal" value={query} onChange={e=>{find(e.target.value);noMatch(false)}} onKeyDown={e=>{if(e.key==="Enter")lookup(e.shiftKey)}}/>
          {missing && "No match"}<button title="Previous" onClick={()=>lookup(true)}><ChevronUp/></button>
          <button title="Next" onClick={()=>lookup()}><ChevronDown/></button>
          <button title="Close search" onClick={()=>{showSearch(false);active.term.focus()}}><X/></button></div>}
        {!active&&prefs&&home&&<Home desk={desk} tabs={tabs} list={list} workspaces={library.layouts.length} devices={library.devices.length} edit={editor} select={select} run={n=>actions[n]()}/>}
        {!active && prefs && !home && <Suspense fallback={<p role="status">Opening SSH settings…</p>}><Connections list={list} key={revision} saved={editing} lock={lock} refresh={reload}
          close={tabs.length?()=>select(tabs.at(-1)):undefined}
          opened={(result,profile)=>void add(result.id,"ssh",{profile,details:result.details}).catch(e=>warn(String(e)))}/></Suspense>}
        {details && active?.remote && <div className="details"><b>{active.endpoint}</b>
          <code>{active.remote.details.fingerprint}</code>
          <p>{active.remote.details.key} · {active.remote.details.kex} · {active.remote.details.cipher}</p>
          <button onClick={()=>inspect(false)}>Close</button></div>}
        {active&&prefs&&<Panes current={active} tabs={splitting?pair:[active]} focus={select} vertical={vertical} ratio={ratio} resize={n=>resize(Math.min(80,Math.max(20,n)))} prefs={prefs}/>}
      </article>
      {files&&<Suspense fallback={null}><Workspace id={files.id} title="Files" endpoint={files.endpoint+" · #"+files.id} close={()=>{dock(undefined);active?.term.focus()}}/></Suspense>}
    </section>
    <footer><i className={active?.ended?"off":""}/>{active?(active.ended?"Exited · ":"")+active.endpoint:"Ready"}<span className="last">{active && active.term.cols+" × "+active.term.rows}</span>{active?.remote?"SSH-2":active?.label?"Unencrypted":"Windows"}<button className="eventButton" disabled={locked} aria-label="Session health and notifications" onClick={()=>{showHealth(true);networkPage(true);setOps(true)}}>Events · {notes.length}</button></footer>
    {settings&&prefs&&<Customize active={active} refresh={refresh} prefs={prefs} save={save} desk={desk} update={update} close={()=>showSettings(false)}/>}
    {shelf&&<Shelf library={library} list={list} importLibrary={persist} wanted={wanted} close={()=>{openShelf(false);want("")}} restore={restore} save={saveLayout} remove={name=>persist({...library,layouts:library.layouts.filter(l=>l.name!==name)})}/>}
    {prefs && device && <Suspense fallback={null}><Device launch={device} profiles={library.devices} update={devices=>persist({...library,devices})} initial={preset} close={()=>{openDevice(undefined);presetDevice(undefined)}} opened={(id,label,ref)=>{openDevice(undefined);presetDevice(undefined);void add(id,"console",undefined,label,ref).catch(e=>warn(String(e)))}}/></Suspense>}
    {automation&&<Suspense fallback={null}><Automation journal={journal} scripts={scripts} history={history} recordCopy={text=>latest.current.copyHistory&&record(h=>remember(h,text))} clear={()=>record([])} tabs={tabs.filter(t=>t.remote&&!t.ended)} close={()=>{setAutomation(false);script(false);openJournal(false)}}/></Suspense>}
    {quick&&<QuickOpen initial={initialSearch} close={()=>{setQuick(false);prefill("")}} items={[
      {label:"Home",kind:"Action",open:dashboard},
      {label:"Scripts and snippets",kind:"Action",open:snippets},
      {label:"Settings",kind:"Action",open:()=>showSettings(true)},
      {label:"New SSH connection",kind:"Action",open:()=>editor()},
      {label:"Device console",kind:"Action",open:()=>openDevice([])},
      ...shells.map(s=>({label:names[s],kind:"Local shell",open:()=>void launch(s)})),
      {label:"Network planner and inventory",kind:"Action",open:()=>{networkPage(true);setOps(true)}},
      {label:"Operations",kind:"Action",open:()=>setOps(true)},
      {label:"Troubleshooting journal",kind:"Action",open:()=>{openJournal(true);setAutomation(true)}},
      {label:"Automation",kind:"Action",open:()=>setAutomation(true)},
      {label:"Workspaces",kind:"Action",open:()=>openShelf(true)},
      ...tabs.map(t=>({label:t.title+" · "+t.id,detail:t.group+" · "+t.endpoint+(t.pinned?" · pinned":""),kind:t.ended?"Exited":"Session",open:()=>select(t)})),
      ...list.map(s=>({label:s.profile.name+" · "+s.profile.host,detail:[s.profile.folder,s.profile.port,s.profile.favorite?"favorite":""].filter(Boolean).join(" · "),kind:"SSH profile",open:()=>editor(s)})),
      ...library.layouts.map(l=>({label:l.name,kind:"Workspace",detail:l.slots.length+" tabs",open:()=>{want(l.name);openShelf(true)}})),
      ...library.devices.map(d=>({label:d.name,detail:[d.settings.protocol,d.settings.host,d.settings.protocol==="Serial"?"":d.settings.port].filter(Boolean).join(" · "),kind:"Device",open:()=>{presetDevice(d);openDevice([])}}))
    ]}/>}
    {ops&&<Suspense fallback={null}><Operations startNetwork={startNetwork} data={{list,devices:library.devices,sessions:tabs,notes,notify,health,clear:()=>setNotes([]),console:launch=>{
      setOps(false);networkPage(false);presetDevice(undefined);openDevice(launch)
    },review:id=>{
      setOps(false);networkPage(false)
      const saved=list.find(s=>"ssh-"+s.profile.id===id)
      if(saved)return editor(saved)
      const device=library.devices.find(d=>"device-"+d.id===id)
      if(device){presetDevice(device);openDevice([])}
    }}} tabs={tabs.filter(t=>t.remote&&!t.ended)} close={()=>{setOps(false);networkPage(false)}} terminal={(id,label)=>{setOps(false);networkPage(false);void add(id,"console",undefined,label).catch(e=>warn(String(e)))}}/></Suspense>}
    {tool && active && <Suspense fallback={null}><Workspace id={active.id} title={tool} endpoint={active.endpoint} close={()=>openTool(undefined)}/></Suspense>}
    {review && <dialog ref={dialog} onCancel={()=>setReview(undefined)}><h3>Review paste into {review.tab.endpoint} {review.tab.id}</h3>
      <p>Line breaks can execute commands. Control characters are shown escaped.</p>
      <pre>{displayPaste(review.text)}</pre><button autoFocus onClick={()=>setReview(undefined)}>Cancel</button>
      <button disabled={review.tab.ended} onClick={()=>{review.tab.term.paste(review.text);setReview(undefined)}}>Paste original text</button></dialog>}
  </main>
}
createRoot(document.getElementById("root")!).render(<App/>)
