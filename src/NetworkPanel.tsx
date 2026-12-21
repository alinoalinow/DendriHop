import {useState} from "react"
import {ArrowRight,Monitor,Server,Network,Download} from "lucide-react"
import {block,relationship,pageOf,inventory,inBlock} from "./network"
import type {Saved} from "./profiles"
import type {DeviceProfile} from "./layout"
import {MapView,Backups,Health} from "./NetworkViews"
import type {Notice} from "./infrastructure"
import type {Tab} from "./terminal"
import "./network.css"

export type NetworkData={list:Saved[],devices:DeviceProfile[],sessions:Tab[],health:boolean,notes:Notice[],notify:(s:string)=>void,clear:()=>void,console:(n:[string,number,string,string])=>void,review:(id:string)=>void}
function parse(value:string){try{return block(value)}catch{return null}}
const count=(n:bigint)=>n.toLocaleString("en-US")
export function NetworkPanel({data,save}:{data:NetworkData,save:(text:string)=>void}){
 const [value,set]=useState("192.0.2.10/24"),[compare,other]=useState("")
 const [split,choose]=useState(26),[page,go]=useState(0n)
 const [mode,view]=useState(data.health?"Health":"Subnets"),[query,search]=useState(""),[limit,more]=useState(40)
 const [filter,restrict]=useState(false),[live,only]=useState(false)
 const a=parse(value),b=parse(compare)
 const all=inventory(data.list,data.devices,data.sessions)
 const rows=all.filter(r=>(!live||r.open)&&(!filter||a&&r.kind!=="Serial"&&inBlock(a,r.host))&&
  [r.name,r.host,r.kind,r.route,r.group].join(" ").toLowerCase().includes(query.trim().toLowerCase()))
 const sub=a&&pageOf(a,split,page)
 const items=a?[
  ["Network",a.cidr],["Address count",count(a.count)],
  ["First endpoint",a.first],["Last endpoint",a.last],
  ...(a.bits===32?[["Netmask",a.mask],["Wildcard",a.wildcard],["Broadcast",a.broadcast],["Endpoint count",count(a.usable)]]:[])
 ]:[]
 const relation=a&&b?relationship(a,b)+" · "+b.cidr:""
 function exportPlan(){
  if(!a||!sub)return
  save(["DendriHop · Offline subnet plan",...items.map(pair=>pair.join("   ")),relation,
   "Displayed subnets · page "+(page+1n)+" of "+((sub.total+7n)/8n),...sub.rows].join("\n"))
 }
 return <div className="network">
  <div className="oprow">{["Subnets","Inventory","Topology","Backups","Health"].map(m=><button key={m} aria-pressed={m===mode} onClick={()=>view(m)}>{m}</button>)}
  <small className="last">Offline · No probes or DNS requests</small></div>
  {mode==="Topology"?<MapView rows={all} data={data}/>:mode==="Backups"?<Backups rows={all} data={data}/>:mode==="Health"?<Health data={data}/>:mode==="Subnets"?<>
  <div className="netGrid"><label>Address or CIDR<input aria-label="Address or CIDR" value={value} maxLength={96} onChange={e=>{
    const v=e.target.value,n=parse(v);set(v);go(0n);if(n)choose(Math.min(n.bits,n.prefix+2))
   }}/></label>
   <label>Compare with<input placeholder="Optional address or CIDR" value={compare} maxLength={96} onChange={e=>other(e.target.value)}/></label></div>
   {!a||!sub?<p role="alert">Enter an IPv4 or IPv6 address with an optional prefix.</p>:<>
   {compare&&<p role="status" className={b?"":"alarm"}>{relation||"Invalid comparison address"}</p>}
   <dl className="netGrid">{items.map(([label,text])=><div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}</dl>
   <p>{a.bits===128?"IPv6 range includes all addresses. There is no broadcast.":a.prefix===31?"Both addresses are counted for a point-to-point link.":a.prefix===32?"This route identifies one address.":"Endpoint counts exclude network and broadcast addresses."}</p>
   <div className="oprow"><label>Split into <select aria-label="Child prefix" value={split} onChange={e=>{choose(+e.target.value);go(0n)}}>{Array.from({length:a.bits-a.prefix+1},(_,i)=><option key={i} value={i+a.prefix}>/{i+a.prefix}</option>)}</select></label>
   <strong>{count(sub.total)} blocks</strong>
   <button className="last" disabled={!!compare&&!b} onClick={exportPlan}><Download/>Export page</button></div>
   <div className="netGrid">{sub.rows.map(v=><button key={v} title="Inspect this network" onClick={()=>{set(v);choose(Math.min(split+2,a.bits));go(0n)}}>{v}</button>)}</div>
   <div className="oprow"><button disabled={!page} onClick={()=>go(0n)}>First</button><button disabled={!page} onClick={()=>go(page-1n)}>Previous</button>
   <small>Page {count(page+1n)} of {count((sub.total+7n)/8n)}</small>
   <button disabled={(page+1n)*8n>=sub.total} onClick={()=>go(page+1n)}>Next</button>
   <button disabled={(page+1n)*8n>=sub.total} onClick={()=>go((sub.total-1n)/8n)}>Last</button></div>
   <button className="oprun" onClick={()=>{search("");only(false);restrict(true);view("Inventory")}}>View saved IPs in {a.cidr}</button>
   </>}
  </>:<>
   <div className="opmetrics">{[["Saved",all.length],["Open",all.filter(r=>r.open).length],["SSH",all.filter(r=>r.kind==="SSH").length],["GNS3",all.filter(r=>r.kind==="GNS3").length]].map(([name,total])=><div key={name}><small>{name}</small><h2>{total}</h2></div>)}</div>
   <div className="oprow"><input type="search" aria-label="Filter inventory" placeholder="Name, group, host or route" value={query} onChange={e=>{search(e.target.value);more(40)}}/>
   <label className="check"><input type="checkbox" checked={live} onChange={()=>only(!live)}/>Open only</label>
   <label className="check"><input type="checkbox" disabled={!a&&!filter} checked={filter} onChange={()=>restrict(!filter)}/>{a?.cidr??"Invalid subnet"}</label>
   <b className="last">{rows.length} / {all.length}</b></div>
   <p>Paths show saved settings. Open indicates a matching session, not verified reachability. Subnet filtering excludes hostnames and serial ports. Select a destination to review it.</p>
   {!rows.length&&<div className="opempty">No matching profiles. Save an SSH connection or device, or clear the filters.</div>}
   {rows.slice(0,limit).map(r=><button className="route" key={r.id} onClick={()=>data.review(r.id)}>
    <Monitor/><span>This PC</span><ArrowRight/><Network/><span>{r.route}</span><ArrowRight/><Server/>
    <span><strong>{r.name}</strong><small>{[r.group,r.kind,r.host,r.port||""].filter(Boolean).join(" · ")}</small></span>
    <span className={r.open?"live":""}>{r.open?"Open":"Unknown"}</span></button>)}
   {limit<rows.length&&<button onClick={()=>more(limit+40)}>Show more</button>}
  </>}
 </div>
}
