import {useEffect,useRef,useState} from "react"
import {Search,CornerDownLeft} from "lucide-react"

import {searchItems} from "./desk"
type Item={detail?:string,label:string,kind:string,open:()=>void}
export function QuickOpen({items,close,initial}:{initial:string,items:Item[],close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 const [query,filter]=useState(initial),[index,select]=useState(0)
 const matches=searchItems(items,query)
 const offset=Math.floor(index/50)*50
 useEffect(()=>{ref.current?.showModal()},[])
 useEffect(()=>{ref.current?.querySelector(".choice")?.scrollIntoView({block:"nearest"})},[index,query])
 function choose(i:number){const item=matches[i];if(item){close();item.open()}}
 return <dialog ref={ref} className="quick" onCancel={close} aria-label="Quick open">
 <div><Search/><input role="combobox" aria-expanded="true" aria-controls="quickResults" aria-activedescendant={matches[index]?"match"+index:undefined} autoFocus aria-label="Search sessions and actions" maxLength={200} value={query} placeholder="Find sessions, profiles or actions…" onChange={e=>{filter(e.target.value);select(0)}}
 onKeyDown={e=>{
    if(e.nativeEvent.isComposing)return
    if(e.key==="Enter"){e.preventDefault();choose(index)}
    if(matches.length&&["ArrowUp","ArrowDown"].includes(e.key)){e.preventDefault();select((index+matches.length+(e.key==="ArrowUp"?-1:1))%matches.length)}
 }}/><button onClick={close}>Esc</button></div>
 <small className="matchCount" role="status">{matches.length} results · Search by name, folder, address or protocol</small>
 <div className="choices" id="quickResults" role="listbox" aria-label="Results">{matches.length===0&&<p>No matches</p>}
 {matches.slice(offset,offset+50).map((item,i)=><button tabIndex={-1} role="option" aria-selected={index===offset+i} id={"match"+(offset+i)} key={offset+i} className={index===offset+i?"choice":""} onClick={()=>choose(offset+i)}>
 <span>{item.label}{item.detail&&<small>{item.detail}</small>}</span><small>{item.kind}</small>{index===offset+i&&<CornerDownLeft/>}</button>)}</div>
 {matches.length>50&&<div className="paging"><button disabled={!offset} onClick={()=>select(offset-50)}>Previous</button>{offset+1}–{Math.min(offset+50,matches.length)}<button disabled={offset+50>=matches.length} onClick={()=>select(offset+50)}>Next</button></div>}
 </dialog>
}
