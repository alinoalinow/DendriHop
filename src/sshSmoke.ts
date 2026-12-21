import {createRoot} from "react-dom/client"
import {createElement} from "react"
import {Workspace} from "./Tools"
import {invoke} from "@tauri-apps/api/core"
import {connect,Saved} from "./profiles"
import {Prefs,Tab} from "./terminal"

async function waitFor(selector:string){
  for(let i=0;i<300;i++){
    const element=document.querySelector<HTMLElement>(selector)
    if(element)return element
    await new Promise(resolve=>setTimeout(resolve,30))
  }
  throw Error("Missing editor control")
}
async function fill(label:string,value:string){
  const field=Array.from(document.querySelectorAll(".sheet label")).find(l=>l.firstChild?.textContent?.startsWith(label))
    ?.querySelector<HTMLInputElement|HTMLSelectElement>("input,select")
  if(!field)throw Error("Missing field")
  const select=field instanceof HTMLSelectElement
  const prototype=select?HTMLSelectElement.prototype:HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(prototype,"value")!.set!.call(field,value)
  field.dispatchEvent(new Event(select?"change":"input",{bubbles:true}))
  await new Promise(resolve=>setTimeout(resolve,20))
}
async function page(title:string){
  const button=Array.from(document.querySelectorAll<HTMLButtonElement>(".pages button")).find(b=>b.textContent===title)
  if(!button)throw Error("Missing settings page")
  button.click()
  await new Promise(resolve=>setTimeout(resolve,25))
}

async function typeValue(selector:string,value:string){
 const field=await waitFor(selector)
 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(field,value)
 field.dispatchEvent(new Event("input",{bubbles:true}))
 await new Promise(resolve=>setTimeout(resolve,40))
}
export async function testLayout(phase:string|null,stage:(n:number)=>void){
 stage(56)
 ;(await waitFor("header button[title=Home]")).click()
 await waitFor(".home .launchpad")
 ;(await waitFor(".homeTop button")).click()
 const theme=await waitFor(".custom[open] select") as HTMLSelectElement
 for(const value of ["Light","Dark"]){
   theme.value=value
   theme.dispatchEvent(new Event("change",{bubbles:true}))
   await waitFor(value==="Light"?"main.light":"main:not(.light)")
 }
 ;(await waitFor(".custom button[aria-label='Close settings']")).click()
 await new Promise(resolve=>setTimeout(resolve,60))
 stage(55)
 ;(await waitFor("button[aria-label='Quick open']")).click()
 await typeValue(".quick[open] input","Automation")
 const action=await waitFor(".quick .choice")
 if(!action.textContent?.includes("Automation")||document.querySelectorAll(".quick .choices button").length!==1)throw Error("Quick open failed")
 action.click()
 stage(51)
 ;(await waitFor(".flow[open] .target input")).click()
 await waitFor(".flow .target .alarm")
 ;(await waitFor(".flow .oprun")).click()
 const preview=await waitFor(".flow .preview")
 if(!preview.textContent?.includes("This PC")||document.querySelector(".flow .events"))throw Error("Workflow preview")
 ;(await waitFor(".flow .oprun")).click()
 await waitFor(".flow .events")
 await waitFor(".flow .target")
 const history=document.querySelector(".flow .events")?.textContent
 if(!history?.includes("Completed")||history.split("exit 0").length!==4)throw Error("Local workflow")
 stage(59)
 ;(await waitFor(".flow .outcome button")).click()
 const retention=await waitFor(".journal select[aria-label='Journal retention']:enabled") as HTMLSelectElement
 if(retention.value!=="0")throw Error("Journal must start disabled")
 retention.value="7"
 retention.dispatchEvent(new Event("change",{bubbles:true}))
 const saveNote=await waitFor(".journal .oprun:enabled")
 const note=document.querySelector<HTMLTextAreaElement>(".journal textarea")!.value
 if(!note.includes("3 checks passed")||note.includes("This PC")||note.includes("exit 0"))throw Error("Unexpected summary")
 saveNote.click()
 ;(await waitFor(".journalList button")).click()
 await waitFor(".journalList button[aria-pressed=true]")
 ;(await waitFor(".flow button[aria-label='Close automation']")).click()
 await new Promise(resolve=>setTimeout(resolve,80))
 ;(await waitFor("button[title='Operations']")).click()
 stage(52)
 await waitFor(".ops[open] .opempty")
 ;(await waitFor(".ops .opnav button:last-child")).click()
 await waitFor(".ops input[type=password]")
 if(document.querySelector(".ops pre"))throw Error("Assistant must start empty")
 ;(await waitFor(".ops details summary")).click()
 const symptom=await waitFor("textarea[aria-label='Local symptom']")
 Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value")!.set!.call(symptom,"Host key changed")
 symptom.dispatchEvent(new Event("input",{bubbles:true}))
 if(!(await waitFor(".ops details p[role=status]")).textContent?.includes("fingerprint")||document.querySelector<HTMLTextAreaElement>(".ops fieldset textarea")?.value)throw Error("Local advice isolation")
 ;(await waitFor(".ops .opnav button:nth-child(2)")).click()
 stage(53)
 await typeValue(".ops fieldset input[placeholder='Hostname or IP']","127.0.0.1")
 ;(await waitFor(".ops .oprun:enabled")).click()
 const output=await waitFor(".ops pre")
 if(output.classList.contains("alarm")||!output.textContent?.includes("127.0.0.1"))throw Error("Loopback diagnostics failed")
 ;(await waitFor(".ops button[aria-label='Close operations']")).click()
 await new Promise(resolve=>setTimeout(resolve,80))
 stage(58)
 ;(await waitFor("button[title='Operations']")).click()
 ;(await waitFor(".ops .opnav button:nth-child(3)")).click()
 await typeValue(".network input[aria-label='Address or CIDR']","2001:db8::1/64")
 if(!(await waitFor(".network dd")).textContent?.includes("2001:db8::/64"))throw Error("IPv6 plan")
 await typeValue(".network input[aria-label='Address or CIDR']","192.0.2.8/31")
 if(!(await waitFor(".network dl")).textContent?.includes("192.0.2.9"))throw Error("Point to point")
 ;(await waitFor(".network .oprun")).click()
 await waitFor(".network input[type=search]")
 ;(await waitFor(".ops button[aria-label='Close operations']")).click()
 await new Promise(resolve=>setTimeout(resolve,80))
 stage(54)
 if(phase==="restart-read"){
   const item=await waitFor("aside .profile")
   if(!item.textContent?.includes("Test device")||document.querySelector(".tabs>div"))throw Error("Unexpected startup state")
   ;(await waitFor("button[title='Workspaces']")).click()
   const restore=await waitFor(".tools .restore")
   if(!restore.parentElement?.textContent?.includes("Test layout"))throw Error("Saved layout missing")
   restore.click()
   await waitFor(".panes.stack .pane:nth-child(3) .xterm")
   if(document.querySelectorAll(".tabs>div").length!==2||!document.querySelector(".tabs .selected")?.textContent?.includes("Test terminal"))throw Error("Restored tab mismatch")
   return
 }
 const device=await waitFor("aside button")
 device.click()
 await typeValue("input[placeholder='Device name']","Test device")
 const save=Array.from(document.querySelectorAll<HTMLButtonElement>(".tools button")).find(b=>b.textContent==="Save")
 save?.click()
 await waitFor(".tools select option:nth-child(2)")
 ;(await waitFor(".tools button[aria-label=Close]")).click()
 ;(await waitFor("aside .profile")).click()
 await waitFor(".tools select[aria-label='Saved device'] option:nth-child(2)")
 if((document.querySelector("input[placeholder='Device name']") as HTMLInputElement).value!=="Test device")throw Error("Device reload")
 ;(await waitFor(".tools button[aria-label=Close]")).click()
 const shell=Array.from(document.querySelectorAll<HTMLButtonElement>("aside button")).find(b=>b.textContent==="Command Prompt")
 shell?.click()
 ;(await waitFor("button[title='Split side by side']")).click()
 await waitFor(".panes .pane:nth-child(3) .xterm")
 ;(await waitFor("button[title='Split top and bottom']")).click()
 await waitFor(".panes.stack")
 stage(57)
 await waitFor(".sessionGroup button[aria-current=true]")
 ;(await waitFor("footer .eventButton")).click()
 await waitFor(".network .live")
 ;(await waitFor(".network>.oprow:first-child button:nth-child(3)")).click()
 await waitFor(".network .graph .node:not(.center)")
 const upload=await waitFor(".network input[type=file]") as HTMLInputElement
 const projectFile=new DataTransfer()
 projectFile.items.add(new File([JSON.stringify({name:"Lab",topology:{nodes:[{node_id:"a",name:"A",compute_id:"local",console_type:"telnet",console:5001},{node_id:"b",name:"B"}],links:[{nodes:[{node_id:"a"},{node_id:"b"}]}]}})],"lab.gns3"))
 upload.files=projectFile.files
 upload.dispatchEvent(new Event("change",{bubbles:true}))
 await waitFor(".network .oprun")
 if((await waitFor(".network .graph button b")).textContent!=="B")throw Error("Project topology")
 ;(await waitFor(".network>.oprow:first-child button:nth-child(4)")).click()
 const config=await waitFor(".backup:enabled textarea")
 function draft(text:string){
   Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value")!.set!.call(config,text)
   config.dispatchEvent(new Event("input",{bubbles:true}))
 }
 draft("hostname before")
 ;(await waitFor(".backup:enabled .oprun:enabled")).click()
 ;(await waitFor(".backup:enabled button[aria-pressed=false]")).click()
 await waitFor(".backup:enabled button[aria-pressed=true]")
 draft("hostname after")
 ;(await waitFor(".backup textarea + div button:first-of-type:enabled")).click()
 if(!(await waitFor(".network .added")).textContent?.includes("hostname after"))throw Error("Backup compare")
 ;(await waitFor(".ops button[aria-label='Close operations']")).click()
 await new Promise(resolve=>setTimeout(resolve,80))
 for(const [code,position] of [["Digit1","first"],["PageDown","last"],["PageUp","first"]]){
   window.dispatchEvent(new KeyboardEvent("keydown",{code,ctrlKey:true,shiftKey:true,cancelable:true}))
   await waitFor(".tabs>div:"+position+"-child button[aria-current=true]")
 }
 const first=await waitFor(".tabs>div:first-child button")
 const id=first.parentElement!.dataset.tab
 for(const key of ["ArrowRight","ArrowLeft"]){
   first.dispatchEvent(new KeyboardEvent("keydown",{key,altKey:true,shiftKey:true,bubbles:true}))
   await waitFor(".tabs>div:"+(key==="ArrowRight"?"last":"first")+"-child[data-tab='"+id+"']")
 }
 const source=await waitFor(".tabs>div:last-child")
 const target=await waitFor(".pane:first-child")
 const rect=target.getBoundingClientRect()
 const dataTransfer=new DataTransfer()
 source.dispatchEvent(new DragEvent("dragstart",{bubbles:true,dataTransfer}))
 target.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer,clientX:rect.right-2,clientY:rect.top+rect.height/2}))
 await waitFor(".panes:not(.stack) .pane:nth-child(3)")
 first.click()
 await waitFor(".tabs>div:first-child.selected")
 ;(await waitFor("button[title='Split top and bottom']")).click()
 await waitFor(".panes.stack")
 stage(54)
 ;(await waitFor("header button[title=Settings]")).click()
 ;(await waitFor(".custom .line:nth-child(2) button:nth-child(2)")).click()
 await typeValue(".custom input[placeholder='Automatic title']","Test terminal")
 ;(await waitFor(".custom button[aria-label='Close settings']")).click()
 await new Promise(resolve=>setTimeout(resolve,60))
 ;(await waitFor("button[title='Workspaces']")).click()
 await typeValue("input[placeholder='Workspace name']","Test layout")
 ;(await waitFor(".tools .go")).click()
 const restore=await waitFor(".tools .restore")
 const input=await waitFor(".shelf input[type=file]") as HTMLInputElement
 const fileData=new DataTransfer()
 fileData.items.add(new File([JSON.stringify({format:"DendriHop-1",ssh:[],devices:[],layouts:[{name:"Imported",slots:[{shell:"cmd"}],active:0,pair:[],ratio:50,vertical:false}]})],"test.json"))
 input.files=fileData.files
 input.dispatchEvent(new Event("change",{bubbles:true}))
 ;(await waitFor(".shelf .merge:enabled")).click()
 await waitFor(".shelf fieldset:enabled .restore")
 if(document.querySelectorAll(".shelf .restore").length!==2||document.querySelectorAll(".tabs>div").length!==2)throw Error("Workspace import")
 if(phase==="restart-write"){await new Promise(resolve=>setTimeout(resolve,1500));return}
 restore.click()
 await waitFor(".tabs>div:nth-child(4)")
 await waitFor(".panes.stack .pane:nth-child(3) .xterm")
}
export async function runSshTest(area:HTMLElement,prefs:Prefs,[port,path]:[number,string]){
  ;(await waitFor("aside .new")).click()
  await waitFor(".sheet")
  const device=await waitFor("aside button")
  device.click()
  await waitFor(".tools[open]")
  for(const protocol of ["Serial","Raw TCP","GNS3","Telnet"]){
    const option=Array.from(document.querySelectorAll<HTMLButtonElement>(".tools button")).find(b=>b.textContent===protocol)
    option?.click()
    await new Promise(resolve=>setTimeout(resolve,35))
    if(option?.getAttribute("aria-pressed")!=="true")throw Error("Protocol selection")
    if(protocol==="Serial"){
      const preset=Array.from(document.querySelectorAll<HTMLButtonElement>(".tools button")).find(b=>b.textContent==="115200 8N1")
      preset?.click()
      await new Promise(resolve=>setTimeout(resolve,35))
      if(document.querySelector<HTMLInputElement>(".tools input[type=number]")?.value!=="115200")throw Error("Serial preset")
    }
    if(protocol==="GNS3"){
      const command=await waitFor("input[aria-label='GNS3 Telnet command']:not([value=''])")
      if(!(command as HTMLInputElement).value.includes("--gns3"))throw Error("Missing console command")
    }
  }
  ;(await waitFor(".tools button[aria-label=Close]")).click()
  await fill("Host name","127.0.0.1")
  await fill("Port",String(port))
  await fill("Username","fixture")
  await fill("Password","fixture-only")
  await fill("Saved name","Fixture")
  const remember=await waitFor(".sheet input[type=checkbox]")
  remember.click()
  await page("Network")
  await fill("IP family","v4")
  await page("SSH")
  await fill("Cipher","aes256-ctr")
  const compression=await waitFor(".sheet input[type=checkbox]")
  compression.click()
  await page("Terminal")
  await fill("Terminal type","vt100")
  await fill("Scrollback","1000")
  const save=await waitFor(".actions .last")
  save.click()
  await waitFor(".notice")
  const item=await waitFor("aside .profile")
  item.click()
  await waitFor("input[placeholder^='Stored securely']")
  const reuse=await waitFor(".sheet input[type=checkbox]")
  reuse.click()
  await waitFor(".sheet input[type=password][placeholder='']")
  ;(await waitFor(".actions .primary")).click()
  if(!(await waitFor(".sheet [role=alert]")).textContent?.includes("Enter a password"))throw Error("Saved credential opt-out failed")
  reuse.click()
  await waitFor("input[placeholder^='Stored securely']")
  const [record]=await invoke<Saved[]>("profiles")
  if(!record.stored || !record.profile.compression || record.profile.ip!=="v4" || JSON.stringify(record).includes("fixture-only"))throw Error("Profile failed")
  const p=record.profile
  const launch=await waitFor(".actions .primary")
  launch.click()
  const fingerprint=(await waitFor(".trust code")).textContent
  if(!fingerprint?.startsWith("SHA256:"))throw Error("Missing fingerprint")
  const session=await connect(p,"",true,2,fingerprint)
  if(session.status!=="Connected"||session.details.cipher!==p.cipher)throw Error("Negotiation failed")
  let failed=false
  const tab=new Tab(session.id,"ssh",()=>{failed=true},()=>{},()=>{},{profile:p,details:session.details})
  try{
    tab.mount(area,prefs)
    tab.term.input("fixture-check\r")
    for(let i=0;i<100&&!tab.search.findNext("fixture-response");i++){
      await new Promise(resolve=>setTimeout(resolve,50))
    }
    if(failed||!tab.search.findNext("fixture-response")||tab.term.options.scrollback!==1000)throw Error("Remote terminal failed")
    if(!(await invoke<string>("sample",{id:session.id})).includes("host=fixture"))throw Error("SSH monitoring")
    const report=await invoke<string>("workflow_step",{id:session.id,action:"Hostname",value:"",seconds:5})
    if(report.trim()!=="fixture")throw Error("Remote workflow")
    await invoke("exercise_tools",{id:session.id})
    const mount=document.createElement("div")
    area.append(mount)
    const panel=createRoot(mount)
    try{
      panel.render(createElement(Workspace,{title:"Files",endpoint:"fixture",id:session.id,close:()=>{}}))
      const row=await waitFor(".dock[open] .rows bdi")
      if(row.textContent!=="test.txt"||row.closest("dialog:modal"))throw Error("Dock listing")
    }finally{panel.unmount();mount.remove()}
    const listing=await invoke<{entries:string[][]}>("directory",{id:session.id,path:"/",action:"list",name:"",newName:""})
    if(listing.entries[0]?.[0]!=="test.txt")throw Error("SFTP listing")
    for(const [action,name,newName,expected] of [["mkdir","sample","","sample"],["rename","sample","renamed","renamed"],["rmdir","renamed","","test.txt"],["delete","test.txt","",""]]){
      const result=await invoke<{entries:string[][]}>("directory",{id:session.id,path:"/",action,name,newName})
      if(expected?!result.entries.some(e=>e[0]===expected):result.entries.length)throw Error("Folder operation")
    }
  }finally{tab.dispose()}
  const mismatch=await connect(p,"",true,3).catch(String)
  if(typeof mismatch!=="string"||!mismatch.includes("Host key changed"))throw Error("Host key enforcement failed")
  const denied=await connect(p,"incorrect",false,4).catch(String)
  if(typeof denied!=="string"||!denied.includes("Authentication denied"))throw Error("Wrong password accepted")
  const key=await invoke<Saved>("save_profile",{profile:{...p,keyPath:path},secret:"test-passphrase",remember:true})
  const login=await connect(key.profile,"",true,5)
  if(login.status!=="Connected")throw Error("Key authentication failed")
  await invoke("finish",{id:login.id})
  for(const route of ["http","socks5"]){
    const routed=await connect({...p,route,proxyHost:"127.0.0.1",proxyPort:port},"fixture-only",false,6)
    if(routed.status!=="Connected")throw Error("Proxy failed")
    await invoke("finish",{id:routed.id})
  }
  const attempt=connect({...p,auth:"interactive"},"",false,8)
  for(let n=0;n<100;n++){
    await new Promise(resolve=>setTimeout(resolve,30))
    const challenge=await invoke<{round:number,prompts:string[]}|null>("challenge")
    if(challenge){
      if(challenge.prompts[0]!=="Fixture code")throw Error("Unexpected prompt")
      await invoke("respond",{round:challenge.round,answers:["test-code"]})
      break
    }
  }
  const interactive=await attempt
  if(interactive.status!=="Connected")throw Error("Interactive failed")
  await invoke("finish",{id:interactive.id})
  const jump=await connect({...p,id:null,route:"jump",jump:p.id,host:"fixture.invalid",pin:fingerprint},"fixture-only",false,9)
  if(jump.status!=="Connected")throw Error("Jump failed")
  await invoke("finish",{id:jump.id})
  const agent=await connect({...p,auth:"agent"},"",false,10)
  if(agent.status!=="Connected")throw Error("Agent failed")
  await invoke("finish",{id:agent.id})
  for(const protocol of ["Raw TCP","Telnet","GNS3"]){
    const id=await invoke<number>("open_console",{settings:{protocol,host:"127.0.0.1",port,timeout:3,echo:false,crlf:true,bits:8,stop:1,baud:9600,flow:"none",parity:"none"}})
    await invoke("input",{id,data:"ping\r"})
    let data=""
    for(let i=0;i<100&&!data.includes("pong");i++){
      await new Promise(resolve=>setTimeout(resolve,20))
      data+=String.fromCharCode(...(await invoke<number[]|null>("output",{id})??[]))
    }
    await invoke("finish",{id})
    if(!data.includes("pong"))throw Error(protocol+" echo failed")
  }
  await invoke("forget_host",{host:p.host,port,fingerprint})
  if((await invoke<Saved[]>("profiles"))[0].stored)throw Error("Stale credential")
  await invoke("delete_profile",{id:p.id})
  if((await invoke<Saved[]>("profiles")).length!==0)throw Error("Delete failed")
}
