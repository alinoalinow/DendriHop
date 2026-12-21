import {Terminal} from "@xterm/xterm"
import {FitAddon} from "@xterm/addon-fit"
import {SearchAddon} from "@xterm/addon-search"
import {invoke} from "@tauri-apps/api/core"
import {pastePolicy} from "./security"
import {destination,Remote} from "./profiles"

export type Shell = "cmd"|"powershell"
export const names = {cmd:"Command Prompt",powershell:"PowerShell",ssh:"SSH",console:"Console"}
export const themes = {
  Graphite:{background:"#0d1114",foreground:"#dae4e6",cursor:"#54dfbd"},
  Midnight:{background:"#11162c",foreground:"#e2e8ff",cursor:"#91b2ff"},
  Paper:{background:"#f7f5ef",foreground:"#26333a",cursor:"#087460"}
}
export type Prefs = {size:number,font:string,palette:keyof typeof themes,width:number}
export class Tab {
  term = new Terminal({scrollback:5000,cursorBlink:true,allowProposedApi:false,allowTransparency:false})
  fit = new FitAddon()
  search = new SearchAddon()
  host = document.createElement("div")
  deviceId?:string
  ended = false
  timer = 0
  idle = 0
  observer = new ResizeObserver(()=>this.fit.fit())
  constructor(public id:number,public shell:Shell|"ssh"|"console",public error:(message:string)=>void,
    review:(tab:Tab,text:string)=>void,public refresh:()=>void,public remote?:Remote,public label?:string){
    if(remote){
      const p=remote.profile
      this.term.options.minimumContrastRatio=p.contrast||1
      this.term.options.lineHeight=(p.lineHeight||10)/10
      this.term.parser.registerCsiHandler({prefix:"?",final:"h"},params=>{
        const blocked=[...(p.disableMouse?[9,1000,1002,1003,1005,1006,1015,1016]:[]),...(p.disableAlt?[47,1047,1049]:[])]
        return params.some(n=>typeof n==="number"&&blocked.includes(n))
      })
      this.term.options.scrollback=p.scrollback
      this.term.options.cursorStyle=p.cursor
      this.term.options.cursorBlink=p.blink
      this.term.options.convertEol=p.convertEol
    }
    this.term.loadAddon(this.fit)
    this.term.loadAddon(this.search)
    this.term.parser.registerOscHandler(52,()=>true)
    this.host.addEventListener("paste",event=>{
      event.preventDefault()
      event.stopImmediatePropagation()
      const text=event.clipboardData?.getData("text/plain")??""
      switch(pastePolicy(text)){
        case "oversize":error("Paste exceeds 64 KiB.");break
        case "review":review(this,text);break
        case "direct":this.term.paste(text)
      }
    },true)
    this.host.addEventListener("drop",e=>e.preventDefault(),true)
    this.host.addEventListener("contextmenu",e=>e.preventDefault())
    this.term.onData(data=>{
      if(this.ended)return
      if(this.timer&&this.idle>0){clearTimeout(this.timer);this.timer=window.setTimeout(()=>void this.pump(),8)}
      this.idle=0
      void invoke("input",{id,data}).catch(e=>{if(!this.ended)error(String(e))})
    })
    this.term.onResize(({cols,rows})=>{
      if(!this.ended) void invoke("resize",{id,cols,rows}).catch(e=>{if(!this.ended)error(String(e))})
      refresh()
    })
    this.term.attachCustomKeyEventHandler(event=>{
      if(this.remote?.profile.backspace && event.key==="Backspace" && !event.ctrlKey && !event.altKey){
        if(event.type==="keydown")this.term.input("\x08")
        return false
      }
      if(event.ctrlKey && event.shiftKey && ["KeyC","KeyF","KeyT","KeyW"].includes(event.code)) return false
      return true
    })
  }
  get title(){
    return this.remote?(this.remote.profile.name||destination(this.remote.profile)):this.label||names[this.shell]
  }
  get endpoint(){
    return this.remote?destination(this.remote.profile):this.label||names[this.shell]
  }
  mount(parent:HTMLElement,p:Prefs,focus=true){
    parent.append(this.host)
    this.apply(p)
    if(!this.term.element){
      this.term.open(this.host)
      void this.pump()
    }
    this.observer.observe(this.host)
    this.fit.fit()
    if(focus)this.term.focus()
  }
  apply(p:Prefs){
    this.term.options.fontFamily='"'+p.font+'", Consolas, monospace'
    this.term.options.fontSize=this.remote?.profile.fontSize||p.size
    this.term.options.theme=themes[this.remote?.profile.palette||p.palette]
    if(this.host.isConnected)this.fit.fit()
  }
  async pump(){
    this.timer=0
    if(this.ended)return
    try{
      const data=new Uint8Array(await invoke<ArrayBuffer>("terminal_frame",{id:this.id}))
      if(this.ended)return
      if(!data.length){
        this.end()
        this.refresh()
      }else if(data.length>1){
        this.idle=0
        this.term.write(data.subarray(0,-1),()=>void this.pump())
      }else this.timer=window.setTimeout(()=>void this.pump(),this.host.isConnected?(++this.idle<10?12:Math.min(100,this.idle*3)):350)
    }catch(e){if(!this.ended){this.error(String(e));this.end();this.refresh()}}
  }
  end(){
    if(this.ended)return
    this.ended=true
    clearTimeout(this.timer)
    return invoke<void>("finish",{id:this.id}).catch(e=>this.error(String(e)))
  }
  dispose(){
    const closed=this.end()
    this.observer.disconnect()
    this.host.remove()
    this.term.dispose()
    return closed
  }
}
