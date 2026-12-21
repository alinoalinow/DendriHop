import {useEffect,useState} from "react"
import {invoke} from "@tauri-apps/api/core"
import {BookOpen,ShieldCheck} from "lucide-react"
type Note={subject:string,kind:string,body:string}
type Entry={id:number,updated:number,note:Note}
type Book={days:number,version:number,entries:Entry[]}
const empty:Note={subject:"",kind:"Note",body:""}
export function Journal({draft}:{draft:string}){
 const [book,set]=useState<Book>(),[busy,lock]=useState(false),[error,warn]=useState("")
 const [entry,select]=useState<number|null>(null)
 const [note,edit]=useState<Note>(draft?{subject:"Workflow review",kind:"Workflow",body:draft}:empty)
 const [query,filter]=useState(""),[kind,category]=useState("")
 const [status,say]=useState("")
 async function request(action:string,fields:object={}){
  lock(true);warn("");say("")
  try{
   const next=await invoke<Book>("journal",{request:action==="read"?{action}:{action,version:book?.version,...fields}})
   set(next)
   if(action==="save"||action==="delete"||action==="retention"&&!next.days){
    select(null);edit(empty);filter("");category("")
    say(action==="save"?"Entry saved":action==="delete"?"Entry deleted":"Journal disabled and cleared")
   }
   if(entry!==null&&!next.entries.some(e=>e.id===entry)){select(null);edit(empty)}
  }catch(e){warn(String(e))}finally{lock(false)}
 }
 useEffect(()=>{void request("read")},[])
 const matches=book?.entries.filter(e=>(!kind||e.note.kind===kind)&&
   (e.note.subject+" "+e.note.body).toLowerCase().includes(query.trim().toLowerCase()))??[]
 const kinds=["Note","Incident","Resolved","Workflow"].map(k=><option key={k}>{k}</option>)
 return <div className="journal">
 <div className="oprow"><ShieldCheck/><strong>Private journal</strong>
 <select aria-label="Journal retention" disabled={!book||busy} value={book?.days??0} onChange={e=>{
  const days=+e.target.value
  if(book&&days<book.days&&!confirm(days?"Delete entries older than "+days+" days?":"Disable storage and permanently delete all journal entries?"))return
  void request("retention",{days})
 }}>
 <option value={0}>Storage off</option>{[7,30,90].map(n=><option key={n} value={n}>Keep for {n} days</option>)}</select>
 <small className="last">{book?.entries.length??0} / 100 entries</small></div>
 <p>Notes use Windows account protection. Expiry runs when the journal is opened or changed. Nothing is attached to AI requests. Keep secrets out and verify old information.</p>
 {error&&<p className="alarm" role="alert">{error}</p>}
 <div role="status">{status}</div>
 <fieldset disabled={busy} className="flowgrid">
 <div className="opcard"><div className="oprow"><BookOpen/><strong>Timeline</strong></div>
 <div className="oprow"><input type="search" aria-label="Search journal" placeholder="Find a host or issue" value={query} onChange={e=>filter(e.target.value)}/>
 <select aria-label="Filter entries" value={kind} onChange={e=>category(e.target.value)}><option value="">All types</option>{kinds}</select></div>
 <div className="journalList">{matches.map(e=><button key={e.id} aria-pressed={entry===e.id} onClick={()=>{select(e.id);edit(e.note);say("");warn("")}}>
  <strong>{e.note.subject}</strong><small>{e.note.kind} · {new Date(e.updated*1000).toLocaleString()}</small></button>)}
 {!matches.length&&<p>{book?.days?"No matching entries.":"Choose a retention period to enable storage."}</p>}</div></div>
 <div className="opcard"><div className="oprow"><strong>{entry===null?"New entry":"Edit entry"}</strong>
 <select aria-label="Entry type" value={note.kind} onChange={e=>edit({...note,kind:e.target.value})}>{kinds}</select>
 <button onClick={()=>{select(null);edit(empty);say("");warn("")}}>New</button></div>
 <input aria-label="Subject" maxLength={80} placeholder="Device or incident title" value={note.subject} onChange={e=>edit({...note,subject:e.target.value})}/>
 <textarea aria-label="Journal text" maxLength={2000} placeholder="Symptoms, checks and resolution…" value={note.body} onChange={e=>edit({...note,body:e.target.value})}/>
 <div className="oprow"><button className="oprun" disabled={!book?.days||!note.subject.trim()||!note.body.trim()} onClick={()=>void request("save",{id:entry,note})}>Save entry</button>
 {entry!==null&&<button onClick={()=>{if(confirm("Delete this entry?"))void request("delete",{id:entry})}}>Delete</button>}</div>
 <small>Save explicitly before leaving this page. Drafts are temporary.</small></div>
 </fieldset></div>
}
