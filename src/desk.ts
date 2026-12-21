export const defaults={light:false,compact:false,showOverview:true,showSessions:true,toolsFirst:false,showSaved:true,showTools:true,startSSH:false,reviewPaste:false,copyHistory:false,reader:false,contrast:false,blink:true,spacing:10,cursor:'block' as 'block'|'bar'|'underline',quick:"P",newTab:"T",find:"F",close:"W",copy:"C"}
export type Desk=typeof defaults
export const bindings={quick:"Quick open",newTab:"New session",find:"Find",close:"Close",copy:"Copy"}
export const commands=Object.keys(bindings) as (keyof typeof bindings)[]
export function decodeDesk(raw:string|null):Desk{
 const d={...defaults}
 try{
  const x=JSON.parse(raw||"{}")
  for(const k of ["light","compact","showOverview","showSessions","toolsFirst","showSaved","showTools","startSSH","reviewPaste","copyHistory","reader","contrast","blink"] as const)if(typeof x[k]==="boolean")d[k]=x[k]
  if(Number.isInteger(x.spacing)&&x.spacing>=10&&x.spacing<=16)d.spacing=x.spacing
  if(["block","bar","underline"].includes(x.cursor))d.cursor=x.cursor
  const keys=commands.map(k=>x[k])
  if(keys.every(k=>typeof k==="string"&&/^[A-Z]$/.test(k)&&k!=="V")&&new Set(keys).size===keys.length)for(const k of commands)d[k]=x[k]
 }catch{}
 return d
}
export function move<T>(items:T[],from:number,to:number){
 if(from<0||to<0||from>=items.length||to>=items.length||from===to)return items
 const next=items.slice()
 next.splice(to,0,...next.splice(from,1))
 return next
}
// Keep interactive bursts responsive. Input and reattaching a pane reset this backoff.
export function pollDelay(idle:number,visible:boolean){
 if(!visible)return idle<5?100:750
 return idle<6?10:idle<12?25:idle<20?60:150
}
export function remember(items:string[],text:string){return [text,...items.filter(x=>x!==text)].slice(0,20)}

export function sessionIndex(code:string,current:number,count:number){
 if(!count)return -1
 if(code==="PageDown")return (current+1)%count
 if(code==="PageUp")return current<=0?count-1:current-1
 const index=/^Digit[1-8]$/.test(code)?Number(code.at(-1))-1:-1
 return index<count?index:-1
}

export function sessionGroups<T extends {group:string}>(tabs:T[]){
 const groups=new Map<string,T[]>()
 for(const tab of tabs){
   const entries=groups.get(tab.group)
   if(entries)entries.push(tab)
   else groups.set(tab.group,[tab])
 }
 return [...groups]
}

export function searchItems<T extends {label:string,kind:string,detail?:string}>(items:T[],query:string){
 const q=query.trim().toLowerCase(),terms=q.split(/\s+/)
 if(!q)return items
 return items.map(item=>{
   const label=item.label.toLowerCase()
   const text=[label,item.kind,item.detail].join(" ").toLowerCase()
   return {item,score:!terms.every(t=>text.includes(t))?0:label===q?4:label.startsWith(q)?3:label.includes(q)?2:1}
 }).filter(r=>r.score).sort((a,b)=>b.score-a.score).map(r=>r.item)
}
