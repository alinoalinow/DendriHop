import test from "node:test"
import assert from "node:assert/strict"
import {starter,step,execute,parse,preview,renderSnippet} from "../src/workflow.ts"
const targets=[0,1,2].map(id=>({id,label:"target"+id,production:id===1}))
const signal=new AbortController().signal
test("declarative extensions reject extra capabilities, code and invalid limits",()=>{
 assert.deepEqual(parse(JSON.stringify(starter)),starter)
 for(const x of [{api:2},{capability:"shell"},{steps:[step("exec")]},{script:"code"},{parallel:3},{timeout:1},{retries:-1},{steps:[]},{steps:[{...step("Disk"),command:"foo"}]}])
 assert.throws(()=>parse(JSON.stringify({...starter,...x})))
 assert.throws(()=>parse("x".repeat(16385)))
})
test("preview identifies production and rejects missing or repeated targets",()=>{
 assert.match(preview(starter,targets,""),/PRODUCTION · target1/)
 assert.throws(()=>preview(starter,[],""))
 assert.throws(()=>preview(starter,[targets[0],targets[0]],""))
 assert.throws(()=>preview({...starter,steps:[step("Service")]},targets,"bad;command"))
 assert.equal(renderSnippet("show {{value}}","example"),"show example")
 assert.throws(()=>renderSnippet("show {{value}}","a\nb"))
 assert.throws(()=>renderSnippet("abc\x1b",""))
})
test("bound concurrency, preserve sequence, respect failure branch and retry",async()=>{
 const calls=[],events=[]
 let active=0,peak=0
 const plan={...starter,retries:1,parallel:2,stop:false,steps:[step("Clock"),{action:"Disk",when:"After failure"},{action:"Hostname",when:"After success"}]}
 await execute(plan,targets,"",signal,async(id,a)=>{
   calls.push(id+a);peak=Math.max(peak,++active)
   await new Promise(r=>setTimeout(r,5));active--
   if(!id&&a==="Clock")throw Error("Exit 1")
   return "ok"
 },()=>true,s=>events.push(s))
 assert.equal(peak,2)
 assert.deepEqual(calls.filter(s=>s.startsWith("0")),["0Clock","0Clock","0Disk","0Hostname"])
 assert.deepEqual(calls.filter(s=>s.startsWith("1")),["1Clock","1Hostname"])
 assert.equal(events.at(-1),"Completed with errors")
})
test("stop, cancellation and rejected approval prevent later work",async()=>{
 for(const mode of ["stop","cancel","deny"]){
   let count=0
   const c=new AbortController(),events=[]
   await execute(mode==="deny"?{...starter,steps:[step("Approval"),step("Disk")]}:starter,targets,"",c.signal,async()=>{
    count++;if(mode==="stop")throw Error("Exit 1")
    c.abort();return "ok"
   },()=>false,s=>events.push(s))
   assert.equal(count,mode==="deny"?0:1)
   assert.equal(events.at(-1),mode==="cancel"?"Cancelled":"Stopped")
 }
})
