export const defaults={protocol:"Telnet",host:"127.0.0.1",port:23,timeout:10,baud:9600,bits:8,stop:1,parity:"none",flow:"none",echo:false,crlf:true}
export type DeviceProfile={id:string,name:string,settings:typeof defaults}
export type Slot={shell:"ssh"|"console"|"cmd"|"powershell",ref?:string|number,alias?:string,group?:string,pinned?:boolean}
export type Layout={name:string,slots:Slot[],active:number,pair:number[],vertical:boolean,ratio:number}
export type Library={devices:DeviceProfile[],layouts:Layout[]}
export const empty:Library={devices:[],layouts:[]}
export const storageKey="dendrihop.library.1"
function clean(s:string){
 return typeof s==="string"&&!!s.trim()&&s.length<=80&&!/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/.test(s)
}
export function checkedDevice(d:DeviceProfile):DeviceProfile{
 const s=d.settings
 const range=(v:number,min:number,max:number)=>Number.isInteger(v)&&v>=min&&v<=max
 if(!clean(d.name)||!clean(d.id)||!["Telnet","Raw TCP","GNS3","Serial"].includes(s.protocol)||
 typeof s.host!=="string"||!/^[a-zA-Z0-9.:%_-]{1,253}$/.test(s.host)||
 (s.protocol==="Serial"&&!/^COM[1-9]\d{0,4}$/i.test(s.host))||
 !range(s.port,1,65535)||!range(s.timeout,1,120)||!range(s.baud,1,4294967295)||
 !range(s.bits,5,8)||!range(s.stop,1,2)||!["none","odd","even"].includes(s.parity)||
 !["none","hardware","software"].includes(s.flow)||typeof s.echo!=="boolean"||typeof s.crlf!=="boolean")
 throw Error("Check the device name, address and connection settings.")
 return {id:d.id,name:d.name.trim(),settings:Object.fromEntries(Object.keys(defaults).map(k=>[k,s[k as keyof typeof s]])) as typeof defaults}
}
export function checkedLayout(l:Layout):Layout{
 const index=(v:number)=>Number.isInteger(v)&&v>=0&&v<l.slots.length
 if(!clean(l.name)||!Array.isArray(l.slots)||!l.slots.length||l.slots.length>8||!index(l.active)||
 !Array.isArray(l.pair)||!(l.pair.length===0||l.pair.length===2&&l.pair.every(index)&&l.pair[0]!==l.pair[1])||
 typeof l.vertical!=="boolean"||!Number.isFinite(l.ratio)||l.ratio<20||l.ratio>80)throw Error("Invalid workspace.")
 const slots=l.slots.map(({shell,ref,alias,group,pinned})=>{
   const meta:Partial<Slot>={}
   for(const [k,v] of [["alias",alias],["group",group]] as const){
     if(v===undefined||v==="")continue
     if(!clean(v)||v.length>40||/\p{Cf}/u.test(v))throw Error("Invalid tab name or group.")
     meta[k]=v.trim()
   }
   if(pinned===true)meta.pinned=true
   if(shell==="cmd"||shell==="powershell")return {...meta,shell}
   if(shell==="ssh"&&typeof ref==="number"&&Number.isSafeInteger(ref)&&ref>0||shell==="console"&&typeof ref==="string"&&clean(ref))return {...meta,shell,ref}
   throw Error("Save SSH and device profiles before saving this workspace.")
 })
 return {name:l.name.trim(),active:l.active,slots,pair:l.pair,vertical:l.vertical,ratio:l.ratio}
}
export function decode(raw:string|null):Library{
 if(raw===null)return empty
 const data=JSON.parse(raw)
 return {devices:data.devices.map(checkedDevice),layouts:data.layouts.map(checkedLayout)}
}

type ProfileRef={profile:{id:number|null,name:string,host:string,port:number}}
function sshRefs(data:Library,list:ProfileRef[]){
 const ids=new Set(data.layouts.flatMap(l=>l.slots.filter(s=>s.shell==="ssh").map(s=>s.ref)))
 return [...ids].map(id=>{
   const p=list.find(s=>s.profile.id===id)?.profile
   if(!p)throw Error("A referenced SSH profile is missing.")
   return [p.id,p.name,p.host,p.port]
 })
}
function validate(data:Library){
 if(data.devices.length>1000||data.layouts.length>200)throw Error("Backup exceeds 1,000 devices or 200 layouts.")
 const ids=new Set(data.devices.map(d=>d.id))
 if(ids.size!==data.devices.length||new Set(data.layouts.map(l=>l.name)).size!==data.layouts.length)throw Error("Duplicate entries in backup.")
 if(data.layouts.some(l=>l.slots.some(s=>s.shell==="console"&&!ids.has(String(s.ref)))))throw Error("A referenced device is missing.")
}
export function backup(library:Library,list:ProfileRef[]){
 const data=decode(JSON.stringify(library))
 validate(data)
 const text=JSON.stringify({format:"DendriHop-1",...data,ssh:sshRefs(data,list)})
 if(new TextEncoder().encode(text).length>1048576)throw Error("Backup exceeds 1 MiB.")
 return text
}
export function mergeBackup(text:string,existing:Library,list:ProfileRef[]){
 if(new TextEncoder().encode(text).length>1048576)throw Error("Backup exceeds 1 MiB.")
 const raw=JSON.parse(text)
 if(raw?.format!=="DendriHop-1")throw Error("Choose a DendriHop workspace backup.")
 const incoming=decode(text)
 validate(incoming)
 if(JSON.stringify(raw.ssh)!==JSON.stringify(sshRefs(incoming,list)))throw Error("SSH references differ from this computer.")
 const merged=decode(JSON.stringify(existing))
 for(const d of incoming.devices){
   const match=merged.devices.find(x=>x.id===d.id||x.name.toLowerCase()===d.name.toLowerCase())
   if(!match)merged.devices.push(d)
   else if(JSON.stringify(match)!==JSON.stringify(d))throw Error("Conflicting device "+d.name+". No changes made.")
 }
 for(const l of incoming.layouts){
   const found=merged.layouts.find(x=>x.name===l.name)
   if(!found)merged.layouts.push(l)
   else if(JSON.stringify(found)!==JSON.stringify(l))throw Error("Conflicting layout "+l.name+". No changes made.")
 }
 validate(merged)
 return merged
}
