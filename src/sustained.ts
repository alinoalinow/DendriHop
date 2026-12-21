import {invoke} from "@tauri-apps/api/core"
import {Tab,type Prefs} from "./terminal"

const pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms))
// Fixed local workload only. Never accept user commands or external targets.
export async function exercise(prefs:Prefs){
 const area=document.createElement("div")
 area.style.cssText="position:fixed;inset:0;display:grid;grid-template-columns:repeat(2,50%);grid-template-rows:repeat(4,25%);background:#101618"
 document.body.append(area)
 const tabs:Tab[]=[]
 let bytes=0,frames=0,batches=0,stage=60,failed=false,passed=false
 const delays:number[]=[]
 try{
  await invoke("memory_mode",{idle:false})
  for(let i=0;i<8;i++){
   const id=await invoke<number>("launch",{shell:"cmd",cols:60,rows:18})
   const tab=new Tab(id,"cmd",()=>{failed=true},()=>{failed=true},()=>{})
   const write=tab.term.write.bind(tab.term)
   tab.term.write=(data,callback)=>{bytes+=data.length;frames++;write(data,callback)}
   tabs.push(tab)
   const cell=document.createElement("div")
   cell.className="stage"
   area.append(cell)
   tab.mount(cell,prefs,false)
  }
  function contains(t:Tab,token:string){
   const b=t.term.buffer.active
   const last=b.baseY+b.cursorY
   for(let i=last;i>=Math.max(0,last-10);i--)if(b.getLine(i)?.translateToString(true).includes(token))return true
   return false
  }
  stage=61

  for(let i=0;i<160&&!tabs.every(t=>contains(t,">"));i++)await pause(50)
  if(!tabs.every(t=>contains(t,">")))throw Error("Startup")
  bytes=frames=0
  stage=62
  const start=performance.now()
  let tick=start,report=start,progress=start
  async function publish(finished:boolean){
   const sorted=[...delays].sort((a,b)=>a-b)
   await invoke("workload_progress",{seconds:Math.round((performance.now()-start)/1000),batches,bytes,frames,p95:Math.round(sorted[Math.ceil(sorted.length*.95)-1]||0),finished})
  }
  do{
   const marker="DH"+batches+"X"
   tabs.forEach((t,i)=>t.term.input("@for /L %i in (1,1,2000) do @echo "+marker+i+"-%i-abcdefghijklmnopqrstuvwxyz0123456789\r"))
   while(!tabs.every((t,i)=>contains(t,marker+i+"-2000-abc"))){
    await pause(40)
    const now=performance.now()
    delays.push(Math.max(0,now-tick-40));tick=now
    if(failed||tabs.some(t=>t.ended)||now-progress>20000)throw Error("Stalled")
    if(now-report>2000){await publish(false);report=now}
   }
   for(const [i,t] of tabs.entries()){
    if(t.term.options.scrollback!==5000||t.term.buffer.active.length>t.term.rows+5000||tabs.some((_,j)=>j!==i&&contains(t,marker+j+"-2000-abc")))throw Error("Session isolation")
   }
   batches++
   progress=performance.now()
  }while(progress-start<90000)
  stage=63
  if(batches<2||bytes<100000||failed)throw Error("Insufficient output")
  await publish(true)
  await Promise.all(tabs.map(t=>t.dispose()))
  tabs.length=0
  area.remove()
  await invoke("memory_mode",{idle:true})
  await pause(7000)
  passed=true
 }finally{
  await Promise.all(tabs.map(t=>t.dispose()))
  await invoke("smoke_complete",{passed,stage})
 }
}
