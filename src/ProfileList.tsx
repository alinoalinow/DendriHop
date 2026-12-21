import React,{useState} from "react"
import {KeyRound,Plus,Server,Star} from "lucide-react"
import {destination,Saved} from "./profiles"

export function ProfileList({list,edit,selected,online}:{online:Set<number>,list:Saved[],selected?:number|null,edit:(saved?:Saved)=>void}){
  const [filter,setFilter]=useState("")
  const [limit,more]=useState(60)
  const matches=React.useMemo(()=>list.filter(({profile:p})=>[p.name,p.folder,destination(p)].join(" ").toLowerCase().includes(filter.toLowerCase()))
    .sort(({profile:a},{profile:b})=>Number(b.favorite)-Number(a.favorite)||a.folder.localeCompare(b.folder)||a.name.localeCompare(b.name)),[list,filter])
  return <>

    <button className="new" onClick={()=>edit()}><Plus/>New connection</button>
    {list.length>0 && <input className="filter" type="search" aria-label="Find connections" placeholder="Find connections" value={filter} onChange={e=>{setFilter(e.target.value);more(60)}}/>}
    {list.length>0&&!matches.length&&<p className="emptySessions">No matching connections</p>}
    {matches.slice(0,limit).map(saved=><button aria-current={saved.profile.id===selected?"true":undefined} className="profile" key={saved.profile.id} onClick={()=>edit(saved)} title={destination(saved.profile)}>
      {saved.profile.favorite?<Star fill="currentColor"/>:<Server/>}
      <span>{saved.profile.name}<small>{saved.profile.folder||saved.profile.host}</small></span>
      {saved.profile.id!=null&&online.has(saved.profile.id)&&<i title="Open session" aria-label="Open session"/>}
      {saved.stored && <KeyRound className="last"/>}
    </button>)}
    {matches.length>limit&&<button className="new" onClick={()=>more(limit+60)}>Show more · {matches.length-limit} left</button>}
  </>
}
