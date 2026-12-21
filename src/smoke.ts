import {invoke} from "@tauri-apps/api/core"
import {Prefs,Tab} from "./terminal"
import {runSshTest,testLayout} from "./sshSmoke"

// Opt-in executable check. Do not accept scripts, paths or arbitrary arguments.
export async function runSmokeTest(prefs:Prefs,phase:string|null){
  if(phase==="sustained")return (await import("./sustained")).exercise(prefs)
  let passed=false,stage=10
  const area=document.createElement("div")
  area.style.cssText="position:fixed;inset:30px;background:#0d1114"
  document.body.append(area)
  const tabs:Tab[]=[]
  let failure=""
  try{
    for(const shell of ["cmd","powershell"] as const){
      stage=shell==="cmd"?10:20
      const id=await invoke<number>("launch",{shell,cols:80,rows:24})
      let reviewed=false
      const tab=new Tab(id,shell,message=>{failure=message},()=>{reviewed=true},()=>{})
      tabs.push(tab)
      tab.mount(area,prefs)
      const command=shell==="cmd"?"set /a 731*313":"42*4567"
      const result=shell==="cmd"?"228803":"191814"
      let sent=false
      for(let attempt=0;attempt<400;attempt++){
        await new Promise(resolve=>setTimeout(resolve,50))
        if(failure||tab.ended)throw Error("Session failed")
        if(!sent && tab.search.findNext(">")){
          tab.term.clearSelection()
          tab.term.input(command+"\r")
          sent=true
        }
        if(tab.search.findNext(result))break
        if(attempt===399)throw Error("Expected output missing")
      }
      stage+=1
      const clipboard=new DataTransfer()
      clipboard.setData("text/plain","echo cancelled\r\n")
      const paste=new ClipboardEvent("paste",{clipboardData:clipboard,bubbles:true,cancelable:true})
      let leaked=false
      const listener=tab.term.onData(data=>{if(data.includes("cancelled"))leaked=true})
      tab.host.querySelector("textarea")?.dispatchEvent(paste)
      listener.dispose()
      if(!reviewed||!paste.defaultPrevented||leaked)throw Error("Paste protection failed")
      stage+=1
      const before=tab.term.cols
      area.style.width=Math.max(280,area.clientWidth-140)+"px"
      tab.fit.fit()
      if(tab.term.cols===before || tab.term.rows<1)throw Error("Invalid layout")
      tab.observer.disconnect()
      tab.host.remove()
    }
    stage=30
    if(tabs[0].search.findNext("191814"))throw Error("Cross-session output")
    for(const tab of tabs){
      stage=31
      await tab.dispose()
      const closed=await invoke("output",{id:tab.id}).then(()=>false,()=>true)
      if(!closed)throw Error("Closed session still accessible")
    }
    tabs.length=0
    stage=32
    if(failure)throw Error(failure)
    stage=40
    const fixture=await invoke<[number,string]|null>("ssh_fixture")
    if(fixture)await runSshTest(area,prefs,fixture)
    stage=50
    await testLayout(phase,n=>stage=n)
    passed=true
  }finally{
    for(const tab of tabs)tab.dispose()
    await invoke("smoke_complete",{passed,stage})
  }
}
