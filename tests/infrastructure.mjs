import test from "node:test"
import assert from "node:assert/strict"
import {configText,compareConfigs,project,routeGraph,pushNotice} from "../src/infrastructure.ts"

test("line comparison aligns repeated sections and normalizes Windows line breaks",()=>{
 const diff=compareConfigs("A\r\nB\r\nA\r\nC","A\nA\nC\nD")
 assert.deepEqual(diff.map(l=>l.mark+l.line),[" A","-B"," A"," C","+D"])
 assert.equal(diff.at(-1).to,4)
 assert.equal(compareConfigs("x","x")[0].mark," ")
})
test("large or hidden configuration text rejected before comparison",()=>{
 for(const value of ["\t","a\n".repeat(1200),"界".repeat(8193),"x\u202e"])assert.throws(()=>configText(value))
})
test("GNS3 links retain non-console nodes and only local consoles get a host",()=>{
 const nodes=[{node_id:"a",name:"A\u202e",console_type:"telnet",console:5000,compute_id:"local",password:"ignore"},
 {node_id:"b",console_type:"telnet",console:5001},{node_id:"c",console_type:"vnc",console:5002}]
 const graph=project(JSON.stringify({topology:{nodes,links:[{nodes:nodes.slice(0,2)}]}}))
 assert.deepEqual(graph.links,[["a","b"]])
 assert.equal(graph.nodes[0].launch[0],"127.0.0.1")
 assert.equal(graph.nodes[1].launch[0],"")
 assert.equal(graph.nodes[2].launch,undefined)
 assert.doesNotMatch(JSON.stringify(graph),/ignore|\u202e/)
})
test("malformed or ambiguous project link data is rejected",()=>{
 const n={node_id:"a"}
 for(const topology of [{nodes:[n,n]},{nodes:[n],links:[{nodes:[n,{node_id:"missing"}]}]},{nodes:[]}]){
   assert.throws(()=>project(JSON.stringify({topology})))
 }
})
test("route map shares a configured jump and keeps direct paths separate",()=>{
 const graph=routeGraph(["Jump · Lab","Direct","Jump · Lab"].map((route,id)=>({id:String(id),name:"node",route})))
 assert.deepEqual(graph.links,[["pc","via-0"],["via-0","0"],["pc","1"],["via-0","2"]])
})
test("local session notices retain the newest 100 events",()=>{
 let events=[]
 for(let i=0;i<120;i++)events=pushNotice(events,String(i))
 assert.equal(events.length,100)
 assert.equal(events[0].message,"119")
 assert.equal(events.at(-1).message,"20")
})
