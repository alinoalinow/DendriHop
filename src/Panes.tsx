import React,{useEffect,useRef,useState} from "react"
import {Columns2,Rows2,Square,X,LayoutGrid} from "lucide-react"
import type {Tab} from "./terminal"
import {Prefs,themes} from "./appearance"
import {Layout,Library,backup,mergeBackup} from "./layout"
import {invoke} from "@tauri-apps/api/core"
import type {Saved} from "./profiles"
import "./panes.css"

export function Panes({tabs,current,focus,prefs,vertical,ratio,resize}:{tabs:Tab[],current:Tab,focus:(t:Tab)=>void,prefs:Prefs,vertical:boolean,ratio:number,resize:(n:number)=>void}){
  const grid=useRef<HTMLDivElement>(null)
  const split=tabs.length===2
  const tracks=ratio+"% 6px minmax(0,1fr)"
  useEffect(()=>{current.term.focus()},[current,split,vertical])
  return <div ref={grid} className={"panes "+(vertical?"stack":"")} style={split?vertical?{gridTemplateRows:tracks}:{gridTemplateColumns:tracks}:{}}>
    {tabs.map((tab,i)=><React.Fragment key={tab.id}>
      {i===1&&<div role="separator" aria-valuemin={20} aria-valuemax={80} aria-valuenow={Math.round(ratio)} aria-label="Resize terminals" aria-orientation={vertical?"horizontal":"vertical"} tabIndex={0} className="divider"
        onKeyDown={e=>{if(e.key.startsWith("Arrow"))resize(ratio+(["ArrowUp","ArrowLeft"].includes(e.key)?-3:3))}}
        onDoubleClick={()=>resize(50)} onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId)){
          const rect=grid.current!.getBoundingClientRect()
          resize(100*(vertical?(e.clientY-rect.top)/rect.height:(e.clientX-rect.left)/rect.width))
        }}}/>}
      <div data-tab={tab.id} className={"pane "+(current===tab?"focused":"")} onFocusCapture={()=>focus(tab)} onPointerDown={()=>focus(tab)}
        style={{background:themes[tab.palette||tab.remote?.profile.palette||prefs.palette].background}}>
        {split&&<button className="paneLabel" onClick={()=>tab.term.focus()}><i className={tab.ended?"off":""}/>{tab.endpoint} · {tab.id}</button>}
        <Mount tab={tab} prefs={prefs}/>
      </div>
    </React.Fragment>)}
  </div>
}
function Mount({tab,prefs}:{tab:Tab,prefs:Prefs}){
  const stage=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    tab.mount(stage.current!,prefs,false)
    let settle=0
    let dpi:MediaQueryList
    function onScale(){
      watch()
      clearTimeout(settle)
      settle=window.setTimeout(()=>{
        if(!tab.host.isConnected||!tab.host.clientWidth||!tab.host.clientHeight)return
        tab.fit.fit()
        tab.term.refresh(0,tab.term.rows-1)
      },120)
    }
    function watch(){
      dpi=matchMedia("(resolution: "+window.devicePixelRatio+"dppx)")
      dpi.addEventListener("change",onScale,{once:true})
    }
    watch()
    return ()=>{clearTimeout(settle);dpi.removeEventListener("change",onScale);tab.observer.disconnect();tab.host.remove()}
  },[tab])
  useEffect(()=>tab.apply(prefs),[tab,prefs.size,prefs.font,prefs.palette])
  return <div className="stage" ref={stage}/>
}
export function Split({active,tabs,split,change}:{active:Tab,tabs:Tab[],split:boolean,change:(vertical:boolean,other?:Tab)=>void}){
  const [picked,pick]=useState(0)
  const others=tabs.filter(t=>t!==active&&!t.ended)
  const target=others.find(t=>t.id===picked)??others.at(-1)
  return <div className="splitbar">
    <select aria-label="Second terminal" value={target?.id??0} onChange={e=>pick(+e.target.value)}>
      {!others.length&&<option value={0}>New PowerShell</option>}
      {others.map(t=><option key={t.id} value={t.id}>{t.title} · {t.id}</option>)}
    </select>
    <button title="Split side by side" onClick={()=>change(false,target)}><Columns2/></button>
    <button title="Split top and bottom" onClick={()=>change(true,target)}><Rows2/></button>
    {split&&<button title="Single pane" onClick={()=>change(false,active)}><Square/></button>}
  </div>
}
export function Shelf({library,list,importLibrary,wanted,save,remove,restore,close}:{library:Library,list:Saved[],importLibrary:(l:Library)=>void,wanted:string,save:(name:string)=>void,remove:(name:string)=>void,restore:(l:Layout)=>Promise<void>,close:()=>void}){
  const layouts=[...library.layouts].sort((a,b)=>Number(b.name===wanted)-Number(a.name===wanted))
  const [preview,stage]=useState<Library>()
  async function transfer(file?:File){
    lock(true);warn("");stage(undefined)
    try{
      if(!file){
        await invoke("save_report",{workspace:true,text:backup(library,list)})
        warn("Workspace backup saved.")
      }else{
        if(file.size>1048576)throw Error("Backup exceeds 1 MiB.")
        stage(mergeBackup(new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer()),library,list))
      }
    }catch(e){warn(String(e))}finally{lock(false)}
  }
  const [name,set]=useState(""),[error,warn]=useState(""),[busy,lock]=useState(false)
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>ref.current?.showModal(),[])
  return <dialog className="tools shelf" aria-label="Workspaces" ref={ref} onCancel={e=>{e.preventDefault();if(!busy)close()}}>
    <div><LayoutGrid/><strong>Workspaces</strong><button className="last" disabled={busy} aria-label="Close workspaces" onClick={close}><X/></button></div>
    <p>Save your open tabs and split layout. Restore opens fresh shells alongside existing tabs. Review SSH and device profiles before connecting.</p>
    <fieldset disabled={busy||!!preview}><div><input aria-label="Workspace name" placeholder="Workspace name" maxLength={80} value={name} onChange={e=>set(e.target.value)}/>
      <button className="go" disabled={!name.trim()} onClick={()=>{try{
        if(layouts.some(l=>l.name===name.trim())&&!confirm("Replace this workspace?"))return
        save(name.trim());set("");warn("")
      }catch(e){warn(String(e))}}}>Save layout</button></div>
    {layouts.map(l=><div className={wanted===l.name?"highlight":""} key={l.name}><strong>{l.name}</strong><small>{l.slots.length} tabs · {l.pair.length?(l.vertical?"Stacked":"Side by side"):"Single pane"}</small>
      <button className="last restore" onClick={()=>{lock(true);restore(l).then(close).catch(e=>{warn(String(e));lock(false)})}}>Restore</button>
      <button onClick={()=>{if(confirm("Delete "+l.name+"?"))try{remove(l.name)}catch(e){warn(String(e))}}}>Delete</button></div>)}</fieldset>
    <details open={!!preview||undefined}><summary>Back up or import workspaces</summary>
      <p>Plain JSON includes saved layouts, tab names, device settings and SSH endpoint references. Keep it private. Credentials, terminal text and snippets are excluded.</p>
      <fieldset disabled={busy}>
       <div><button disabled={!!preview} onClick={()=>transfer()}>Save backup</button>
       <label>Import JSON<input type="file" accept=".json" onChange={e=>{
        const f=e.target.files?.[0];e.target.value="";if(f)void transfer(f)
       }}/></label></div>
       {preview&&<>
        <p>New layouts · {preview.layouts.slice(library.layouts.length).map(l=>l.name).join(", ")||"None"}</p>
        <p>New devices · {preview.devices.slice(library.devices.length).map(d=>d.name+" ("+d.settings.host+")").join(", ")||"None"}</p>
        <div><button onClick={()=>stage(undefined)}>Cancel</button>
        <button className="merge" disabled={preview.layouts.length===library.layouts.length&&preview.devices.length===library.devices.length} onClick={()=>{
          try{importLibrary(preview);stage(undefined);warn("Imported. No sessions opened.")}catch(e){warn(String(e))}
        }}>Import new entries</button></div>
       </>}
      </fieldset>
    </details>
    <output role="status">{error}</output>
  </dialog>
}
