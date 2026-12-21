import {invoke} from "@tauri-apps/api/core"
import {useEffect,useMemo,useRef,useState} from "react"
import {ArrowUpRight,Server,Terminal,SquareTerminal,Cable,Layers,Activity,NotebookText,Workflow,Star,SlidersHorizontal,X} from "lucide-react"
import {Desk,commands,bindings,defaults} from "./desk"
import type {Saved} from "./profiles"
import type {Tab} from "./terminal"
import {Prefs,themes} from "./appearance"

export function Home({desk,list,tabs,workspaces,devices,run,edit,select}:{desk:Desk,list:Saved[],tabs:Tab[],workspaces:number,devices:number,run:(n:number)=>void,edit:(s:Saved)=>void,select:(t:Tab)=>void}){
 const options=[Server,Terminal,SquareTerminal,Cable,Layers,Activity,NotebookText,Workflow]
 const labels=["New SSH","PowerShell","Command Prompt","Device console","Workspaces","Operations","Snippets","Automation"]
 const notes=["Remote server","Local shell","Windows shell","Serial, TCP & GNS3",workspaces+" saved","Monitor & diagnose","Scripts & history","Build a workflow"]
 const cards=(a:number,b:number)=><div className="launchpad">{options.slice(a,b).map((Icon,j)=>{
  const i=a+j
  return <button key={i} onClick={()=>run(i)}><Icon/><ArrowUpRight className="arrow"/><b>{labels[i]}</b><small>{notes[i]}</small></button>
 })}</div>
 const saved=useMemo(()=>{
   const first:Saved[]=[],favorites:Saved[]=[]
   for(const s of list){
     if(s.profile.favorite)favorites.push(s)
     else if(first.length<5)first.push(s)
     if(favorites.length===5)break
   }
   return favorites.concat(first).slice(0,5)
 },[list])
 const tools=desk.showTools&&<><h2>Tools</h2>{cards(4,8)}</>
 return <div className="home"><div className="canvas">
 <div className="homeTop"><div><div className="eyebrow">DENDRIHOP  /  WORKSPACE</div><h1>Start a session</h1></div>
 <button title="Customize dashboard" onClick={()=>run(8)}><SlidersHorizontal/>Customize</button></div>
 {cards(0,4)}
 {desk.showOverview&&<div className="overview">
  <button onClick={()=>run(10)}><strong>{list.length}</strong>SSH profiles</button>
  <button onClick={()=>run(4)}><strong>{workspaces}</strong>Workspaces</button>
  <button onClick={()=>run(9)}><strong>{devices}</strong>Devices</button>
 </div>}
 {desk.toolsFirst&&tools}
 {desk.showSessions&&tabs.length>0&&<><h2>Sessions <small>{tabs.length} / 8</small></h2><div className="homeList">{[...tabs].sort((a,b)=>Number(b.pinned)-Number(a.pinned)).map(t=><button key={t.id} onClick={()=>select(t)}><i className={t.ended?"off":""}/>{t.pinned&&<Star/>}<b>{t.title} · {t.id}</b><small>{t.ended?"Exited":"Open"}</small></button>)}</div></>}
 {desk.showSaved&&<><h2>Saved connections <small>{list.length}</small></h2><div className="homeList">{saved.map(s=>{
 const p=s.profile,live=tabs.find(t=>!t.ended&&t.remote?.profile.id===p.id)
 return <button key={p.id} onClick={()=>edit(s)}>{p.favorite?<Star/>:<Server/>}<b>{p.name}</b><span>{p.host}</span><small>{live?"Open · "+live.id:"SSH"}</small><ArrowUpRight/></button>
 })}{!saved.length&&<button onClick={()=>run(0)}><Server/>Save your first SSH connection<ArrowUpRight className="last"/></button>}</div></>}
 {!desk.toolsFirst&&tools}
 </div></div>
}
export function Customize({desk,update,prefs,save,active,refresh,close}:{desk:Desk,update:(d:Desk)=>void,prefs:Prefs,save:(p:Prefs)=>void,active?:Tab,refresh:()=>void,close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 const [display,status]=useState("")
 const [page,show]=useState("Interface")
 useEffect(()=>{ref.current?.showModal()},[])
 return <dialog className="custom" aria-label="Settings" ref={ref} onCancel={close}>
 <div className="line"><strong>Settings</strong><button className="last" aria-label="Close settings" onClick={close}><X/></button></div>
 <div className="line">{["Interface","Terminal","Shortcuts","Privacy"].map(p=><button key={p} aria-pressed={p===page} onClick={()=>show(p)}>{p}</button>)}</div>
 {page==="Privacy"?<>
 <label className="check"><input type="checkbox" checked={desk.reviewPaste} onChange={e=>update({...desk,reviewPaste:e.target.checked})}/>Review every terminal paste</label>
 <p>Control characters and hidden formatting always require review. The terminal receives the original text if you approve.</p>
 <label className="check"><input type="checkbox" checked={desk.copyHistory} onChange={e=>update({...desk,copyHistory:e.target.checked})}/>Keep copied scripts in memory</label>
 <p>Turning this off clears this window’s history. It does not clear the Windows clipboard or saved scripts. Saved scripts are plain text.</p>
 </>:page==="Interface"?<>
 <button onClick={()=>invoke("next_display").then(()=>status("Moved to the next display.")).catch(e=>status(String(e)))}>Move window to next display</button>
 <span role="status">{display}</span>
 <label>Interface theme<select value={desk.light?"Light":"Dark"} onChange={e=>update({...desk,light:e.target.value==="Light"})}><option>Dark</option><option>Light</option></select></label>
 {([["compact","Compact explorer"],["showOverview","Show profile and workspace counts"],["showSessions","Show current sessions on Home"],["showSaved","Show saved connections on Home"],["toolsFirst","Place tools above sessions"],["showTools","Show tools on Home"],["startSSH","Open SSH editor at startup"]] as const).map(([k,l])=><label key={k} className="check"><input type="checkbox" checked={desk[k]} onChange={()=>update({...desk,[k]:!desk[k]})}/>{l}</label>)}
 </>:page==="Terminal"?<>
 <label className="check"><input type="checkbox" checked={desk.reader} onChange={e=>update({...desk,reader:e.target.checked})}/>Terminal screen reader mode</label>
 <label className="check"><input type="checkbox" checked={desk.contrast} onChange={e=>update({...desk,contrast:e.target.checked})}/>Increase terminal text contrast</label>
 <label>Font<select value={prefs.font} onChange={e=>save({...prefs,font:e.target.value})}>{["Consolas","Cascadia Mono","Courier New"].map(f=><option key={f}>{f}</option>)}</select></label>
 <label>Size · {prefs.size}px<input type="range" min="10" max="26" value={prefs.size} onChange={e=>save({...prefs,size:+e.target.value})}/></label>
 <label>Default palette<select value={prefs.palette} onChange={e=>save({...prefs,palette:e.target.value as Prefs["palette"]})}>{Object.keys(themes).map(f=><option key={f}>{f}</option>)}</select></label>
 <fieldset><legend>Local shells and device consoles</legend>
 <label>Line height · {desk.spacing*10}%<input type="range" min="10" max="16" value={desk.spacing} onChange={e=>update({...desk,spacing:+e.target.value})}/></label>
 <label>Cursor<select value={desk.cursor} onChange={e=>update({...desk,cursor:e.target.value as Desk["cursor"]})}>{["block","bar","underline"].map(c=><option key={c}>{c}</option>)}</select></label>
 <label className="check"><input type="checkbox" checked={desk.blink} onChange={e=>update({...desk,blink:e.target.checked})}/>Blink cursor</label>
 </fieldset>
 {active&&<><label>Tab name<input placeholder="Automatic title" maxLength={40} value={active.alias} onChange={e=>{active.alias=e.target.value;active.describe();refresh()}}/></label>
 <label className="check"><input type="checkbox" checked={active.pinned} onChange={e=>{active.pinned=e.target.checked;refresh()}}/>Pin in Home and the sidebar</label>
 <label>Session group<input maxLength={40} placeholder="Automatic" value={active.customGroup} onChange={e=>{active.customGroup=e.target.value;refresh()}}/></label>
 <label>Session background · {active.id}<select value={active.palette??""} onChange={e=>{active.palette=e.target.value as Tab["palette"]||undefined;active.apply(prefs);refresh()}}><option value="">Use profile or default</option>{Object.keys(themes).map(f=><option key={f}>{f}</option>)}</select></label>
 <label>Session icon<select value={active.symbol} onChange={e=>{active.symbol=e.target.value;refresh()}}>{["Terminal","Server","Device","Star"].map(v=><option key={v}>{v}</option>)}</select></label></>}
 </>:<>
 {commands.map(k=><label className="shortcut" key={k}>{bindings[k]}<span className="last">Ctrl + Shift +</span><select value={desk[k]} onChange={e=>{const key=e.target.value,other=commands.find(c=>desk[c]===key);update({...desk,...(other?{[other]:desk[k]}:{}),[k]:key})}}>{"ABCDEFGHIJKLMNOPQRSTUWXYZ".split("").map(c=><option key={c}>{c}</option>)}</select></label>)}
 <p>Ctrl + Shift + 1–8 selects a tab. Ctrl + Shift + Page Up or Page Down cycles through tabs.</p>
 <p>Choosing an assigned key swaps the shortcuts. Paste stays reserved.</p>
 <button onClick={()=>update({...desk,...Object.fromEntries(commands.map(k=>[k,defaults[k]]))})}>Reset shortcuts</button></>}
 </dialog>
}
