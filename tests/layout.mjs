import assert from "node:assert/strict"
import test from "node:test"
import {backup,mergeBackup,empty,checkedLayout,checkedDevice,defaults,decode} from "../src/layout.ts"
const device={id:"r1",name:"Lab",settings:{...defaults,protocol:"Serial",host:"COM7"}}
const layout={name:"Lab",slots:[{shell:"ssh",ref:42},{shell:"console",ref:"r1"},{shell:"cmd"}],active:1,pair:[0,1],vertical:true,ratio:32}
test("device profiles and split workspace survive serialization",()=>{
 const library={devices:[device],layouts:[layout]}
 assert.deepEqual(decode(JSON.stringify(library)),library)
})
test("only explicit profile fields and references persist",()=>{
 const d=checkedDevice({...device,settings:{...device.settings,password:"secret"}})
 const l=checkedLayout({...layout,slots:[{shell:"ssh",ref:7,password:"secret"},{shell:"cmd",command:"secret"}]})
 assert.ok(!JSON.stringify([l,d]).includes("secret"))
})
test("reject invalid sessions, pane indices, ratios and device paths",()=>{
 for(const slot of [{shell:"cmd /c echo"},{shell:"ssh"},{shell:"console",ref:0}]){
  assert.throws(()=>checkedLayout({...layout,slots:[slot,{shell:"cmd"}]}))
 }
 for(const fields of [{pair:[0,0]},{pair:[1,3]},{ratio:200},{active:-1}])assert.throws(()=>checkedLayout({...layout,...fields}))
 for(const host of ["COM0","C:/file","COM2\r","name@host"])assert.throws(()=>checkedDevice({...device,settings:{...device.settings,host}}))
})

const profiles=[{profile:{id:42,name:"Router",host:"lab",port:22,keyPath:"private",user:"secret"}}]
test("workspace exports whitelist fields and preserve tab organization",()=>{
 const data={devices:[device],layouts:[{...layout,slots:[...layout.slots,{shell:"cmd",alias:"Build",pinned:true,group:"Dev",command:"private"}]}]}
 const text=backup(data,profiles)
 assert.doesNotMatch(text,/secret|private|command|keyPath/)
 const imported=mergeBackup(text,empty,profiles)
 assert.deepEqual(imported,decode(JSON.stringify(data)))
 assert.deepEqual(mergeBackup(text,imported,profiles),imported)
})
test("conflicting backups fail without modifying the library",()=>{
 const data={devices:[device],layouts:[layout]}
 const text=backup(data,profiles)
 const old={layouts:[],devices:[{...device,name:"Other"}]}
 const snapshot=JSON.stringify(old)
 assert.throws(()=>mergeBackup(text,old,profiles),/Conflicting/)
 assert.equal(JSON.stringify(old),snapshot)
 assert.throws(()=>mergeBackup(text,empty,[]),/missing/)
 assert.throws(()=>mergeBackup(text.replace("Router","Fake"),empty,profiles),/differ/)
 assert.throws(()=>mergeBackup("x".repeat(1048577),empty,profiles))
 assert.throws(()=>backup({devices:[],layouts:[layout]},profiles))
 assert.throws(()=>backup({devices:[device,device],layouts:[]},profiles))
})
