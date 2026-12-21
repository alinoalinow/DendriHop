import {useEffect,useRef,useState} from "react"
import {Search,CornerDownLeft} from "lucide-react"

type Item={label:string,kind:string,open:()=>void}
export function QuickOpen({items,close}:{items:Item[],close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 const [query,filter]=useState(""),[index,select]=useState(0)
 const matches=items.filter(i=>(i.label+" "+i.kind).toLowerCase().includes(query.trim().toLowerCase())).slice(0,100)
 useEffect(()=>{ref.current?.showModal()},[])
 useEffect(()=>{ref.current?.querySelector(".choice")?.scrollIntoView({block:"nearest"})},[index,query])
 function choose(i:number){const item=matches[i];if(item){close();item.open()}}
 return <dialog ref={ref} className="quick" onCancel={close} aria-label="Quick open">
 <div><Search/><input autoFocus aria-label="Search sessions and actions" value={query} placeholder="Find sessions, profiles or actions…" onChange={e=>{filter(e.target.value);select(0)}}
 onKeyDown={e=>{
    if(e.nativeEvent.isComposing)return
    if(e.key==="Enter"){e.preventDefault();choose(index)}
    if(matches.length&&["ArrowUp","ArrowDown"].includes(e.key)){e.preventDefault();select((index+matches.length+(e.key==="ArrowUp"?-1:1))%matches.length)}
 }}/><button onClick={close}>Esc</button></div>
 <div className="choices">{matches.length===0&&<p>No matches</p>}
 {matches.map((item,i)=><button key={i} className={index===i?"choice":""} onClick={()=>choose(i)}>
 <span>{item.label}</span><small>{item.kind}</small>{index===i&&<CornerDownLeft/>}</button>)}</div>
 </dialog>
}
