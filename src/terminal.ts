import {Terminal} from "@xterm/xterm"
import {FitAddon} from "@xterm/addon-fit"
import {SearchAddon} from "@xterm/addon-search"
import {invoke} from "@tauri-apps/api/core"
import {pollDelay,type Desk} from "./desk"
import {pastePolicy} from "./security"
import {destination,Remote} from "./profiles"

import {Prefs,Shell,names,themes} from "./appearance"
export type {Prefs,Shell} from "./appearance"
export class Tab {
  term = new Terminal({scrollback:5000,cursorBlink:true,allowProposedApi:false,allowTransparency:false})
  fit = new FitAddon()
  private finder?:SearchAddon
  get search(){
    if(!this.finder){
      this.finder=new SearchAddon()
      this.term.loadAddon(this.finder)
    }
    return this.finder
  }
  host = document.createElement("div")
  deviceId?:string
  palette?:Prefs["palette"]
  alias=""
  pinned=false
  customGroup=""
  get group(){
    return this.customGroup.trim()||this.remote?.profile.folder.trim()||(this.remote?"SSH":this.shell==="console"?"Devices":"Local")
  }
  configure(d:Desk){
    const profile=this.remote?.profile
    this.term.options.screenReaderMode=d.reader
    this.term.options.rescaleOverlappingGlyphs=true
    this.term.options.minimumContrastRatio=d.contrast?Math.max(4.5,profile?.contrast||1):profile?.contrast||1
    if(!profile){
      this.term.options.lineHeight=d.spacing/10
      this.term.options.cursorStyle=d.cursor
      this.term.options.cursorBlink=d.blink
    }
    if(this.host.isConnected)this.fit.fit()
  }
  symbol="Terminal"
  reviewAll=()=>false
  received=0
  lastOutput=0
  onEnd=()=>{}
  ended = false
  timer = 0
  idle = 0
  private frame=0
  private burst=0
  private styleKey=""
  observer = new ResizeObserver(()=>{
    if(!this.frame)this.frame=requestAnimationFrame(()=>{
      this.frame=0
      if(this.host.isConnected&&this.host.clientWidth&&this.host.clientHeight)this.fit.fit()
    })
  })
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
    this.term.parser.registerOscHandler(52,()=>true)
    this.host.addEventListener("paste",event=>{
      event.preventDefault()
      event.stopImmediatePropagation()
      const text=event.clipboardData?.getData("text/plain")??""
      switch(pastePolicy(text,this.reviewAll())){
        case "oversize":error("Paste exceeds 64 KiB.");break
        case "review":review(this,text);break
        case "direct":this.term.paste(text)
      }
    },true)
    this.host.addEventListener("drop",e=>e.preventDefault(),true)
    this.host.addEventListener("contextmenu",e=>e.preventDefault())
    this.term.onData(data=>{
      if(this.ended)return
      this.wake()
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
      if(event.defaultPrevented)return false
      return true
    })
  }
  get title(){
    if(this.alias)return this.alias
    return this.remote?(this.remote.profile.name||destination(this.remote.profile)):this.label||names[this.shell]
  }
  get endpoint(){
    return this.remote?destination(this.remote.profile):this.label||names[this.shell]
  }
  mount(parent:HTMLElement,p:Prefs,focus=true){
    parent.append(this.host)
    this.apply(p,false)
    if(this.timer)this.wake()
    if(!this.term.element){
      this.term.open(this.host)
      void this.pump()
    }
    this.observer.observe(this.host)
    this.fit.fit()
    this.term.refresh(0,this.term.rows-1)
    this.describe()
    if(focus)this.term.focus()
  }
  describe(){
    this.term.textarea?.setAttribute("aria-label",this.title+" · "+this.endpoint+" · terminal "+this.id)
  }
  apply(p:Prefs,fit=true){
    const key=[p.font,this.remote?.profile.fontSize||p.size,this.palette||this.remote?.profile.palette||p.palette].join("/")
    if(key===this.styleKey)return
    this.styleKey=key
    this.term.options.fontFamily='"'+p.font+'", Consolas, monospace'
    this.term.options.fontSize=this.remote?.profile.fontSize||p.size
    this.term.options.theme=themes[this.palette||this.remote?.profile.palette||p.palette]
    if(fit&&this.host.isConnected)this.fit.fit()
  }
  private wake(){
    if(this.timer&&this.idle>0){
      clearTimeout(this.timer)
      this.timer=window.setTimeout(()=>void this.pump(),6)
    }
    this.idle=0
    this.burst=0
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
        this.received+=data.length-1
        this.lastOutput=Date.now()
        this.idle=0
        this.burst=Math.min(this.burst+1,4)
        this.term.write(data.subarray(0,-1),()=>{
          if(this.ended)return
          // Allow a busy producer to fill the next frame. One write in flight per tab.
          if(this.burst===4&&data.length<16384)this.timer=window.setTimeout(()=>void this.pump(),3)
          else void this.pump()
        })
      }else{
        this.burst=0
        this.idle=Math.min(32,this.idle+1)
        this.timer=window.setTimeout(()=>void this.pump(),pollDelay(this.idle,this.host.isConnected))
      }
    }catch(e){if(!this.ended){this.error(String(e));this.end();this.refresh()}}
  }
  end(){
    if(this.ended)return
    this.ended=true
    this.onEnd()
    clearTimeout(this.timer)
    return invoke<void>("finish",{id:this.id}).catch(e=>this.error(String(e)))
  }
  dispose(){
    const closed=this.end()
    this.observer.disconnect()
    cancelAnimationFrame(this.frame)
    this.host.remove()
    this.term.dispose()
    return closed
  }
}
