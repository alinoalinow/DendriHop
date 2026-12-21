import React,{useEffect,useRef,useState} from "react"
import {invoke} from "@tauri-apps/api/core"
import {ArrowRight,Copy,KeyRound,Plus,Save,Server,ShieldCheck,Star,Trash2,X} from "lucide-react"
import {connect,Connection,destination,initial,Profile,Saved} from "./profiles"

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

type Props={list:Saved[],saved?:Saved,lock:(value:boolean)=>void,refresh:()=>Promise<void>,close?:()=>void,opened:(result:Connection,p:Profile)=>void}
type Host=[string,number,string]
const pages=["Session","Network","SSH","Terminal","Proxy","Host keys","Import"]
let sequence=0

export function Connections({list,saved,lock,refresh,close,opened}:Props){
  const [p,set]=useState(saved?.profile??initial)
  const [base,setBase]=useState(saved)
  const [page,show]=useState("Session")
  const [secret,password]=useState("")
  const [keyMode,useKeyFile]=useState(!!p.keyPath)
  const [remember,store]=useState(!!saved?.stored)
  const [notice,message]=useState("")
  const [problem,warn]=useState("")
  const [pending,busy]=useState(false)
  const [saving,setSaving]=useState(false)
  const [challenge,verify]=useState("")
  const [algs,options]=useState<string[][]>([[],[],[]])
  const [hosts,keys]=useState<Host[]>([])
  const [imports,preview]=useState<Partial<Profile>[]>([])
  const [question,ask]=useState<{round:number,instructions:string,prompts:string[]}>()
  useEffect(()=>{
    if(!pending||p.auth!=="interactive"){ask(undefined);return}
    let stopped=false
    async function poll(){
      try{
        const q=await invoke<typeof question>("challenge")
        if(!stopped)ask(q||undefined)
      }catch(e){if(!stopped)warn(String(e))}
    }
    const timer=setInterval(poll,250)
    return ()=>{stopped=true;clearInterval(timer)}
  },[pending,p.auth])
  const token=useRef(0)
  const cancelled=useRef(false)
  const bound=base?.profile
  const stored=!p.auth && !!base?.stored && p.id===bound?.id && p.host===bound?.host && p.port===bound?.port &&
    p.user===bound?.user && p.keyPath===bound?.keyPath && p.pin===bound?.pin
  useEffect(()=>{invoke<string[][]>("algorithms").then(options).catch(e=>warn(String(e)))},[])
  function loadKeys(){return invoke<Host[]>("host_keys").then(keys).catch(e=>warn(String(e)))}
  useEffect(()=>{if(page==="Host keys")void loadKeys()},[page])
  function change(part:Partial<Profile>){
    if("host" in part || "port" in part || "user" in part || "keyPath" in part)password("")
    set({...p,...part})
    message("")
    warn("")
  }
  function check(){
    if(keyMode&&!p.keyPath.trim())throw Error("Enter the private key path on the Session page.")
  }
  async function save(){
    if(pending||saving)return
    setSaving(true)
    try{
      check()
      const result=await invoke<Saved>("save_profile",{profile:p,remember,secret:remember?secret:""})
      setBase(result)
      set(result.profile)
      if(result.stored)password("")
      await refresh()
      warn("")
      message("Connection saved")
    }catch(e){warn(String(e))}
    finally{setSaving(false)}
  }
  async function remove(){
    if(!confirm("Delete this connection and its saved credential?"))return
    try{
      await invoke("delete_profile",{id:p.id})
      reset()
      await refresh()
    }catch(e){warn(String(e))}
  }
  function reset(){
    set(initial);setBase(undefined);store(false);password("");useKeyFile(false);show("Session");warn("");message("")
  }
  async function forget([host,port,fingerprint]:Host){
    if(!confirm("Forget this host key and clear all saved credentials for this host and port?"))return
    try{
      await invoke("forget_host",{host,port,fingerprint})
      if(base && base.profile.host.toLowerCase()===host.toLowerCase() && base.profile.port===port){
        setBase({...base,stored:false})
        store(false)
      }
      await loadKeys()
      await refresh()
    }catch(e){warn(String(e))}
  }
  async function start(approved:string|null=null){
    if(pending||saving)return
    token.current=++sequence
    cancelled.current=false
    lock(true);busy(true);warn("");message("");verify("")
    try{
      check()
      if(!p.auth&&!keyMode&&!secret&&!stored)throw Error("Enter a password on the Session page.")
      const result=await connect(p,secret,stored&&!secret,token.current,approved)
      if(cancelled.current){
        if(result.status==="Connected")await invoke("finish",{id:result.id})
      }else if(result.status==="Verify")verify(result.fingerprint)
      else{password("");opened(result,p)}
    }catch(e){if(!cancelled.current)warn(String(e))}
    finally{busy(false);lock(false)}
  }
  function field(key:keyof Profile,title:string,placeholder="",min?:number,max?:number){
    const numeric=typeof p[key]==="number"
    return <label>{title}<input value={String(p[key])} placeholder={placeholder} min={min} max={max}
      type={numeric?"number":"text"} onChange={e=>change({[key]:numeric?Number(e.target.value):e.target.value})}/></label>
  }
  function toggle(key:keyof Profile,title:string){
    return <label className="check"><input type="checkbox" checked={!!p[key]} onChange={e=>change({[key]:e.target.checked})}/>{title}</label>
  }
  function choice(key:keyof Profile,title:string,values:string[],empty="Library default"){
    return <label>{title}<select value={String(p[key])} onChange={e=>change({[key]:e.target.value})}>
      {values.map(v=><option key={v} value={v}>{v||empty}</option>)}
    </select></label>
  }
  return <div className="editor">
    <div className="sheet">
      <div className="line"><div className="serverIcon"><Server/></div><div className="connectionTitle"><h1>{p.id?"Edit connection":"New SSH connection"}</h1>
        <div className="endpoint" title={p.host?destination(p):undefined}>{p.host?(p.user?destination(p):p.host+" · port "+p.port):"Enter the server address and your sign-in details"}</div></div>
        {close && !pending && <button className="last" title="Return to terminal" onClick={close}><X/></button>}</div>
      {challenge ? <div className="trust">
        <ShieldCheck/><h2>Verify this server</h2><strong>{destination(p)}</strong>
        <p>Compare the fingerprint with a trusted source before sending your credentials.</p>
        <code>{challenge}</code>
        <button onClick={()=>verify("")}>Cancel</button>
        <button className="primary" onClick={()=>start(challenge)}>Trust and connect</button>
      </div> : <>
      <fieldset disabled={pending||saving}>
        <div className="pages">{pages.map(name=><button key={name} aria-pressed={page===name} className={page===name?"current":""} onClick={()=>{show(name);warn("");message("")}}>{name}</button>)}</div>
        {page==="Session" && <>
          <div className="row host">{field("host","Host name or IP","server.example.com")}{field("port","Port","",1,65535)}</div>
          <div className="row">{field("user","Username","Remote account")}
            <label>Authentication<select value={p.auth||(keyMode?"key":"password")} onChange={e=>{
              useKeyFile(e.target.value==="key");change({keyPath:"",agentPin:"",auth:["password","key"].includes(e.target.value)?"":e.target.value});password("");store(false)
            }}><option value="password">Password</option><option value="key">Private key</option><option value="agent">Windows OpenSSH agent</option><option value="pageant">Pageant</option><option value="interactive">Keyboard-interactive</option></select></label></div>
          {keyMode && field("keyPath","Local private key path","C:\\Users\\…\\.ssh\\id_ed25519")}
          {["agent","pageant"].includes(p.auth)&&field("agentPin","Agent identity fingerprint (optional)","SHA256:…")}
          {!p.auth && <><label>{keyMode?"Passphrase (optional)":"Password"}<input type="password" autoComplete="new-password" value={secret}
            placeholder={stored?"Stored securely · type to replace":""} onChange={e=>password(e.target.value)}/></label>
          <label className="check"><input type="checkbox" checked={remember} onChange={e=>store(e.target.checked)}/>Remember credential with Windows protection</label></>}
          <div className="profileDivider">Save as a profile <small>Optional</small></div><div className="row">{field("name","Saved name","Required to save")}{field("folder","Folder","Optional")}</div>
          {toggle("favorite","Favorite")}
        </>}
        {page==="Network" && <>
          <div className="row">{field("timeout","Connect timeout (s)","",1,120)}{field("authTimeout","Authentication timeout (s)","",1,300)}</div>
          <div className="row">{field("keepalive","SSH keepalive (s, 0 disables)","",0,3600)}{field("retries","Missed keepalives","",1,10)}</div>
          <label>IP family<select value={p.ip} onChange={e=>change({ip:e.target.value})}><option value="auto">Automatic</option><option value="v4">IPv4</option><option value="v6">IPv6</option></select></label>
          {toggle("nodelay","Disable Nagle’s algorithm (TCP_NODELAY)")}{toggle("tcpKeepalive","TCP keepalive")}
        </>}
        {page==="SSH" && <>
          <p>Choose the first preference for negotiation. The remaining enabled algorithms follow in library order.</p>
          {choice("kex","Key exchange",["",...algs[0]])}
          <div className="row">{choice("cipher","Cipher",["",...algs[1]])}{choice("hostAlgorithm","Host key",["",...algs[2]])}</div>
          <div className="row">{field("rekey","Rekey interval (minutes)","",1,1440)}{field("rekeyMib","Rekey after (MiB per direction)","",1,1024)}</div>
          {field("pin","Pin host fingerprint (optional)","SHA256:…")}
          {toggle("compression","Prefer SSH compression")}
          <button onClick={()=>change({kex:"",cipher:"",hostAlgorithm:"",compression:false,rekey:60,rekeyMib:1024})}>Reset negotiation defaults</button>
        </>}
        {page==="Terminal" && <>
          {toggle("pty","Request a pseudo-terminal")}
          <div className="row">{choice("term","Terminal type",["xterm-256color","xterm","vt100","linux"])}{field("scrollback","Scrollback lines","",0,50000)}</div>
          <div className="row">{choice("cursor","Cursor",["block","bar","underline"])}{choice("palette","Palette",["","Graphite","Midnight","Paper"],"Global preference")}</div>
          <label>Font size<select value={p.fontSize} onChange={e=>change({fontSize:Number(e.target.value)})}><option value="0">Global preference</option>{Array.from({length:17},(_,i)=><option key={i}>{i+10}</option>)}</select></label>
          <div className="row">{field("contrast","Minimum contrast (0 auto)","",0,21)}{field("lineHeight","Line height (0 auto, 10–20 tenths)","",0,20)}</div>
          {toggle("disableMouse","Block remote mouse reporting")}{toggle("disableAlt","Block alternate screen switching")}
          {toggle("blink","Blink cursor")}{toggle("backspace","Send Control-H for Backspace")}{toggle("convertEol","Add carriage return on line feed")}
        </>}
        {page==="Proxy" && <>
          <label>Connection route<select value={p.route} onChange={e=>change({route:e.target.value,jump:null,proxyPort:e.target.value==="socks5"?1080:8080})}>
          <option value="">Direct</option><option value="http">HTTP CONNECT</option><option value="socks5">SOCKS5</option><option value="jump">SSH jump host</option></select></label>
          {["http","socks5"].includes(p.route)&&<><div className="row host">{field("proxyHost","Proxy hostname")}{field("proxyPort","Port","",1,65535)}</div><p>Unauthenticated proxy. Destination names resolve at the proxy.</p></>}
          {p.route==="jump"&&<><label>Saved jump host<select value={p.jump??""} onChange={e=>change({jump:Number(e.target.value)||null})}>
          <option value="">Select a direct SSH profile</option>{list.filter(s=>s.profile.id!==p.id&&!s.profile.route&&s.profile.auth!=="interactive").map(({profile:j})=><option key={j.id} value={j.id!}>{j.name} · {destination(j)}</option>)}</select></label>
          <p>Verify the jump host directly first. Use a saved credential, an unencrypted key or a local agent.</p></>}
        </>}
        {page==="Import"&&<>
          <p>Preview SSH sessions from this Windows account. Choose one to review, then Save as a new profile. Passwords, commands, tunnels and trust records are excluded.</p>
          <button onClick={()=>invoke<Partial<Profile>[]>("putty_sessions").then(rows=>{preview(rows);message(rows.length+" SSH sessions found")}).catch(e=>warn(String(e)))}>Read PuTTY sessions</button>
          {imports.map((row,i)=><div className="trusted" key={i}><b>{row.name}</b> · {row.host} · {row.port}
          <p>{row.user||"Username required"} · {row.term} · {row.route||"Direct"} {row.keyPath&&"· Key file"}</p>
          <button disabled={row.route==="unsupported"} onClick={()=>{reset();set({...initial,...row});useKeyFile(!!row.keyPath);message("Review imported values and key path before saving.")}}>{row.route==="unsupported"?"Unsupported proxy":"Review profile"}</button></div>)}
        </>}
        {page==="Host keys" && <>
          <p>Trusted server fingerprints for all profiles. Verify a replacement independently before forgetting a key.</p>
          {!hosts.length && <p>No trusted hosts yet.</p>}
          {hosts.map(h=><div className="trusted" key={h.join("|")}><strong>{h[0]} · {h[1]}</strong><code>{h[2]}</code><button onClick={()=>forget(h)}>Forget</button></div>)}
        </>}
      </fieldset>
      {pending&&question&&<form key={question.round} onSubmit={e=>{
        e.preventDefault()
        const answers=new FormData(e.currentTarget).getAll("response")
        invoke("respond",{round:question.round,answers}).then(()=>ask(undefined)).catch(e=>warn(String(e)))
      }}><b>Authentication request from {destination(p)}</b><p>{question.instructions}</p>
      {question.prompts.map((prompt,i)=><label key={i}>{prompt}<input name="response" type="password" autoComplete="off" autoFocus={i===0}/></label>)}
      <button className="primary">Send responses</button></form>}
      {problem && <div role="alert">{problem}</div>}
      {notice && <p className="notice">{notice}</p>}
      <div className="actions">{saving?<span>Saving…</span>:pending?<><span>Connecting to {p.host}…</span><button className="last" onClick={()=>{cancelled.current=true;void invoke("cancel_ssh",{token:token.current})}}>Cancel</button></>:<>
        {p.id && <><button title="Delete connection" onClick={remove}><Trash2/></button>
          <button title="Duplicate without credential" onClick={()=>{change({id:null,name:p.name+" copy"});setBase(undefined);password("");store(false);show("Session")}}><Copy/></button></>}
        <button className="last" onClick={save}><Save/>Save</button>
        <button className="primary" onClick={()=>start()}>Connect<ArrowRight/></button>
      </>}</div>
      </>}
    </div>
  </div>
}
