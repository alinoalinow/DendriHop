export const actions=["Hostname","Clock","Uptime","Disk","Service","Approval"] as const
export const conditions=["Always","After success","After failure"] as const
export type Step={action:typeof actions[number],when:typeof conditions[number]}
export type Plan={api:1,name:string,capability:"system.read",steps:Step[],timeout:number,retries:number,parallel:number,stop:boolean}
export type Target={id:number,label:string,production:boolean}
export const step=(action:Step["action"]):Step=>({action,when:"Always"})
export const starter:Plan={api:1,name:"System overview",capability:"system.read",steps:[step("Hostname"),step("Uptime"),step("Disk")],timeout:10,retries:0,parallel:1,stop:true}
const integer=(n:number,min:number,max:number)=>Number.isInteger(n)&&n>=min&&n<=max
function exact(o:object,keys:string[]){
 return o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))
}
export function validate(x:Plan):Plan{
 if(!exact(x,Object.keys(starter))||x.api!==1||x.capability!=="system.read"||
 typeof x.name!=="string"||!x.name.trim()||x.name.length>60||/[\p{C}]/u.test(x.name)||
 !integer(x.timeout,2,30)||!integer(x.retries,0,2)||!integer(x.parallel,1,2)||typeof x.stop!=="boolean"||
 !Array.isArray(x.steps)||!integer(x.steps.length,1,12)||
 !x.steps.every(s=>exact(s,["action","when"])&&actions.includes(s.action)&&conditions.includes(s.when))||
 x.steps[0].when!=="Always")throw Error("Invalid workflow. Use API 1, system.read, 1–12 supported steps and start with Always.")
 return x
}
export function parse(text:string){
 if(text.length>16384)throw Error("Manifest exceeds 16 KiB")
 return validate(JSON.parse(text))
}
export function preview(plan:Plan,targets:Target[],service:string){
 validate(plan)
 if(!targets.length||targets.length>9||new Set(targets.map(t=>t.id)).size!==targets.length)throw Error("Choose distinct targets")
 if(plan.steps.some(s=>s.action==="Service")&&!/^[a-z0-9][a-z0-9_.-]{0,63}$/i.test(service))throw Error("Enter a single service name")
 return [plan.name+" · read-only",...targets.map(t=>(t.production?"PRODUCTION · ":"")+t.label),
 ...plan.steps.map((s,i)=>(i+1)+". "+s.action+(s.action==="Service"?" "+service:"")+" · "+s.when),
 plan.parallel+" target(s) at once · "+plan.timeout+"s per attempt · "+plan.retries+" retries · "+(plan.stop?"stop on error":"continue on error")].join("\n")
}
export function renderSnippet(body:string,variable:string){
 if(!body.trim()||body.length>4096||/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(body))throw Error("Use 1–4096 printable characters and line breaks.")
 if(body.includes("{{value}}")&&!/^[a-z0-9][a-z0-9_.-]{0,63}$/i.test(variable))throw Error("Provide a simple value for {{value}}.")
 return body.replaceAll("{{value}}",variable)
}
export function hint(error:string){
 if(/host key changed|host identification has changed|fingerprint mismatch/i.test(error))return "Stop connecting. Verify the new fingerprint through an independent trusted channel."
 if(/certificate|schannel/i.test(error))return "Verify the system clock, expected hostname and certificate chain before retrying."
 if(/could not resolve|name resolution|nxdomain/i.test(error))return "Check the hostname spelling, DNS settings and intended network connection."
 if(/connection refused/i.test(error))return "Verify the configured service and port with the administrator."
 if(/no space left|disk full/i.test(error))return "Review free space and quotas before resuming writes."
 if(/timeout|timed out/i.test(error))return "Check connectivity and the step timeout before retrying."
 if(/inactive|not running/i.test(error))return "Check service state and recent maintenance. Verify the service name."
 if(/denied|permission/i.test(error))return "Check the account and approved access policy."
 if(/closed|disconnect/i.test(error))return "Verify the session is still connected."
 if(/busy|concurrency/i.test(error))return "Wait for other checks to finish or lower parallel targets."
 return "Review the failing step and the local event log before retrying."
}
export type Summary={status:string,passed:number,failed:number,skipped:number,failedIds:number[],tips:string[]}
export function brief(r:Summary){
 return [r.status,r.passed+" checks passed · "+r.failed+" failed · "+r.skipped+" skipped",...r.tips].join("\n")
}
export async function execute(plan:Plan,targets:Target[],service:string,signal:AbortSignal,
 run:(id:number,action:string,value:string,seconds:number)=>Promise<string>,approve:(label:string)=>boolean,log:(s:string)=>void){
 preview(plan,targets,service)
 let next=0,halt=false,errors=0,passed=0,skipped=0
 const failed=new Set<number>(),tips=new Set<string>()
 const stopped=()=>signal.aborted||halt
 async function worker(){
  while(!stopped()&&next<targets.length){
   const target=targets[next++]
   let ok=true
   for(const [index,s] of plan.steps.entries()){
    if(stopped())return
    const tag=target.label+" · "+(index+1)+" "+s.action
    if(s.when!=="Always"&&(s.when==="After success")!==ok){skipped++;log(tag+" · skipped");continue}
    if(s.action==="Approval"){
     if(!approve(tag+" — continue?")){halt=true;log(tag+" · denied");return}
     log(tag+" · approved");ok=true;continue
    }
    for(let i=0;i<=plan.retries&&!stopped();i++){
     log(tag+" · attempt "+(i+1))
     try{
      const data=await run(target.id,s.action,s.action==="Service"?service:"",plan.timeout)
      if(signal.aborted)return
      log(tag+" · exit 0\n"+data.slice(0,2000));passed++;ok=true;break
     }catch(e){
      if(signal.aborted)return
      if(i===plan.retries)tips.add(hint(String(e)))
      ok=false;log(tag+" · "+String(e).slice(0,500))
      if(i<plan.retries)await new Promise(r=>setTimeout(r,300*(i+1)))
     }
    }
    if(!ok){failed.add(target.id);errors++;if(plan.stop)halt=true}
   }
  }
 }
 await Promise.all(Array.from({length:plan.parallel},worker))
 const status=signal.aborted?"Cancelled":halt?"Stopped":errors?"Completed with errors":"Completed"
 log(status)
 return {status,passed,failed:errors,skipped,failedIds:[...failed],tips:[...tips]}
}
