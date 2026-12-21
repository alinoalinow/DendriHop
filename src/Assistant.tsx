import {useEffect,useRef,useState} from "react"
import {hint} from "./workflow"
import {Channel,invoke} from "@tauri-apps/api/core"

export default function Assistant(){
 const [symptom,describe]=useState("")
 const [mode,choose]=useState("GPT")
 const [method,select]=useState("tools/list")
 const [name,label]=useState(""),[url,setUrl]=useState(""),[body,write]=useState("")
 const [output,show]=useState(""),[busy,lock]=useState(false),[status,message]=useState("")
 const token=useRef<HTMLInputElement>(null)
 const active=useRef(false)
 useEffect(()=>()=>{if(active.current)void invoke("cancel_assistant")},[])
 const gpt=mode==="GPT",tool=method==="tools/call",resource=method==="resources/read"
 async function send(){
  if(active.current)return
  active.current=true;lock(true);show("");message("Waiting for approval or response…")
  const updates=new Channel<string>()
  updates.onmessage=delta=>show(old=>old+delta)
  const query={mode,method,name:gpt||tool||resource?name:"",url:mode==="HTTP"?url:"",body:gpt||tool?body:"",token:token.current?.value||""}
  if(token.current)token.current.value=""
  try{
   const result=await invoke<string>("ask",{query,updates})
   if(!gpt)show(result)
   message("Request complete")
  }catch(e){message(String(e))}
  finally{lock(false);active.current=false}
 }
 return <>
 <details className="opcard"><summary>Offline troubleshooting · no account required</summary>
 <p>Describe one symptom without credentials. Local rules suggest a check. This field stays separate from provider requests.</p>
 <textarea aria-label="Local symptom" placeholder="For example, connection refused" value={symptom} maxLength={2048} onChange={e=>describe(e.target.value)}/>
 {symptom.trim()&&<><p role="status">{hint(symptom)}</p><button onClick={()=>describe("")}>Clear symptom</button></>}
 </details>
 <fieldset className="oprow" disabled={busy}>
 <select aria-label="Provider" value={mode} onChange={e=>{choose(e.target.value);label("");setUrl("");write("");show("");message("");select("tools/list")}}>
 <option value="GPT">OpenAI · GPT</option><option value="stdio">MCP · Local executable</option><option value="HTTP">MCP · HTTP</option></select>
 {!gpt&&<select aria-label="Request" value={method} onChange={e=>{select(e.target.value);label("");write("{}");show("");message("")}}>
 {["server/discover","tools/list","resources/list","prompts/list","resources/read","tools/call"].map(m=><option key={m}>{m}</option>)}</select>}
 {mode==="HTTP"&&<input style={{flex:1}} placeholder="https://server.example/mcp" value={url} onChange={e=>{setUrl(e.target.value);if(token.current)token.current.value=""}}/>}
 {(gpt||tool||resource)&&<input placeholder={gpt?"Model ID":tool?"Exact tool name":"Resource URI"} value={name} onChange={e=>label(e.target.value)}/>}
 {mode!=="stdio"&&<input key={mode} type="password" autoComplete="off" ref={token} placeholder={gpt?"OpenAI API key":"Optional bearer token"}/>}
 {(gpt||tool)&&<textarea placeholder={gpt?"Type only what you want to send to OpenAI":"Arguments as a JSON object"} maxLength={4096} value={body} onChange={e=>write(e.target.value)}/>}
 <p>{gpt?"Uses your API account and may incur charges. No terminal history is attached.":mode==="stdio"?"Choose a standalone MCP server on a local disk. Check the SHA-256 before granting your Windows permissions.":"Bearer tokens require HTTPS. Plain HTTP is limited to loopback without credentials. Redirects are blocked."} {tool&&!gpt?"Tool calls can change external systems. Check every argument.":""}</p>
 <button className="oprun" onClick={()=>void send()}>Review request</button>
 </fieldset>
 {busy&&<button onClick={()=>void invoke("cancel_assistant")}>Cancel</button>}
 <p role="status">{status}</p>
 {output&&<pre>{output}</pre>}
 </>
}
