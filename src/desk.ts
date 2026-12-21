export const defaults={light:false,compact:false,showSaved:true,showTools:true,startSSH:false,reviewPaste:false,copyHistory:false,quick:"P",newTab:"T",find:"F",close:"W",copy:"C"}
export type Desk=typeof defaults
export const bindings={quick:"Quick open",newTab:"New session",find:"Find",close:"Close",copy:"Copy"}
export const commands=Object.keys(bindings) as (keyof typeof bindings)[]
export function decodeDesk(raw:string|null):Desk{
 const d={...defaults}
 try{
  const x=JSON.parse(raw||"{}")
  for(const k of ["light","compact","showSaved","showTools","startSSH","reviewPaste","copyHistory"] as const)if(typeof x[k]==="boolean")d[k]=x[k]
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
