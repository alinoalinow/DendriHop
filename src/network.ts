import type {Saved} from "./profiles"
import type {DeviceProfile} from "./layout"

function invalid():never{throw Error("Enter a valid IPv4 or IPv6 address and prefix.")}
function ipv4(text:string){
 const parts=text.split(".")
 if(parts.length!==4||parts.some(p=>!/^(0|[1-9]\d{0,2})$/.test(p)||Number(p)>255))invalid()
 return parts.reduce((n,p)=>n*256n+BigInt(p),0n)
}
function address(text:string){
 if(!text.includes(":"))return ipv4(text)
 if(text.includes(".")){
  const i=text.lastIndexOf(":")+1,v=ipv4(text.slice(i))
  text=text.slice(0,i)+(v>>16n).toString(16)+":"+(v&65535n).toString(16)
 }
 const halves=text.split("::")
 const groups=(s:string)=>s?s.split(":"):[]
 const left=groups(halves[0]),right=groups(halves[1])
 const zeros=8-left.length-right.length
 if(halves.length>2||(halves.length===1?zeros!==0:zeros<1))invalid()
 return [...left,...Array(zeros).fill("0"),...right].reduce((v,s)=>{
  if(!/^[0-9a-f]{1,4}$/i.test(s))invalid()
  return v*65536n+BigInt("0x"+s)
 },0n) as bigint
}
export function formatIP(value:bigint,bits:number){
 if(bits===32)return [24n,16n,8n,0n].map(k=>(value>>k)&255n).join(".")
 const words=Array.from({length:8},(_,i)=>((value>>BigInt(112-i*16))&65535n).toString(16))
 let best=-1,size=1
 for(let i=0;i<8;i++){
  let end=i
  while(words[end]==="0")end++
  if(end-i>size){best=i;size=end-i}
 }
 return best<0?words.join(":"):words.slice(0,best).join(":")+"::"+words.slice(best+size).join(":")
}
export function block(input:string){
 if(input.length>96)invalid()
 const parts=input.trim().split("/"),bits=parts[0].includes(":")?128:32
 if(parts.length>2||parts.length===2&&!/^(0|[1-9]\d{0,2})$/.test(parts[1]))invalid()
 const prefix=Number(parts[1]??bits)
 if(prefix>bits)invalid()
 const ip=address(parts[0]),count=1n<<BigInt(bits-prefix)
 const start=ip/count*count,end=start+count-1n
 const fmt=(v:bigint)=>formatIP(v,bits)
 const reserve=bits===32&&prefix<31?1n:0n
 return {bits,prefix,ip,start,end,count,cidr:fmt(start)+"/"+prefix,
  first:fmt(start+reserve),last:fmt(end-reserve),usable:count-2n*reserve,
  mask:fmt((1n<<BigInt(bits))-count),wildcard:fmt(count-1n),broadcast:reserve?fmt(end):"None"}
}
type Block=ReturnType<typeof block>
export function relationship(a:Block,b:Block){
 if(a.bits!==b.bits)return "Different address families"
 if(a.start>b.end||a.end<b.start)return "Disjoint"
 if(a.start===b.start&&a.end===b.end)return "Identical"
 return a.prefix<b.prefix?"Contains comparison":"Inside comparison"
}
export function pageOf(a:Block,prefix:number,page:bigint){
 if(!Number.isInteger(prefix)||prefix<a.prefix||prefix>a.bits||page<0n)throw Error("Invalid subnet prefix or page.")
 const total=1n<<BigInt(prefix-a.prefix),size=1n<<BigInt(a.bits-prefix)
 const rows:string[]=[]
 if(page*8n>=total)throw Error("Page outside this network.")
 for(let i=page*8n;i<total&&rows.length<8;i++)rows.push(formatIP(a.start+i*size,a.bits)+"/"+prefix)
 return {total,rows}
}
export type Live={deviceId?:string,remote?:{profile:Saved["profile"]},ended:boolean}
export function inventory(list:Saved[],devices:DeviceProfile[],tabs:Live[]){
 const map=new Map(list.map(s=>[s.profile.id,s.profile]))
 const ssh=list.map(({profile:p})=>{
  const j=p.jump==null?undefined:map.get(p.jump)
  const route=p.route==="jump"?(j?"Jump · "+j.name+" · "+j.host:"Missing jump host"):
   p.route==="http"||p.route==="socks5"?p.route.toUpperCase()+" · "+p.proxyHost+" · "+p.proxyPort:p.route?"Unknown route":"Direct"
  const open=tabs.some(t=>{
   const r=t.remote?.profile
   return !t.ended&&r&&p.id!=null&&r.id===p.id&&r.host===p.host&&r.port===p.port&&r.user===p.user
  })
  return {id:"ssh-"+p.id,name:p.name,group:p.folder,kind:"SSH",host:p.host,port:p.port,route,open}
 })
 return ssh.concat(devices.map(d=>({id:"device-"+d.id,name:d.name,group:"",kind:d.settings.protocol,host:d.settings.host,
  port:d.settings.protocol==="Serial"?0:d.settings.port,route:d.settings.protocol==="Serial"?"Local port":"Direct",
  open:tabs.some(t=>!t.ended&&t.deviceId===d.id)})))
}
export function inBlock(a:Block,host:string){
 if(host.includes("/"))return false
 try{const b=block(host);return a.bits===b.bits&&a.start<=b.ip&&b.ip<=a.end}catch{return false}
}
