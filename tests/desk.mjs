import {test} from "node:test"
import assert from "node:assert/strict"
import {searchItems,sessionGroups,sessionIndex,pollDelay,move,remember,decodeDesk,defaults} from "../src/desk.ts"
test("dashboard loads only known preferences and complete distinct bindings",()=>{
 assert.deepEqual(decodeDesk("invalid"),defaults)
 assert.deepEqual(decodeDesk(JSON.stringify({...defaults,quick:"V",light:true,password:"x"})),{...defaults,light:true})
 assert.deepEqual(decodeDesk(JSON.stringify({...defaults,close:"T"})),defaults)
 const swap={...defaults,quick:"W",close:"P"}
 assert.deepEqual(decodeDesk(JSON.stringify(swap)),swap)
})
test("idle delays are bounded and reset on activity",()=>{
 for(const visible of [true,false]){
   let previous=0
   for(let i=1;i<=100;i++){
     const delay=pollDelay(i,visible)
     assert.ok(delay>=previous && delay<=(visible?150:750))
     previous=delay
   }
 }
 assert.equal(pollDelay(1,true),10)
 assert.ok(pollDelay(32,false)>pollDelay(32,true))
})
test("reordering preserves session identities and skips missing targets",()=>{
 const a={},b={},c={},prev=[a,b,c]
 const next=move(prev,2,0)
 assert.equal(next[0],c)
 assert.equal(next[2],b)
 assert.equal(prev[0],a)
 assert.equal(move(prev,0,-1),prev)
})
test("explicit command history deduplicates and keeps only 20 most recent entries",()=>{
 let h=[]
 for(let i=0;i<30;i++)h=remember(h,String(i))
 h=remember(h,"11")
 assert.equal(h[0],"11")
 assert.equal(h.length,20)
 assert.equal(new Set(h).size,20)
 assert.ok(!h.includes("9"))
})
test("privacy choices require boolean values and old workspaces default to no history",()=>{
 assert.equal(decodeDesk("{}").copyHistory,false)
 assert.equal(decodeDesk('{"copyHistory":"true"}').copyHistory,false)
 assert.equal(decodeDesk('{"reviewPaste":true}').reviewPaste,true)
 assert.equal(decodeDesk('{"copyHistory":true}').copyHistory,true)
})

test("session navigation wraps, skips missing slots and starts from Home",()=>{
 assert.equal(sessionIndex("PageDown",7,8),0)
 assert.equal(sessionIndex("PageUp",0,8),7)
 assert.equal(sessionIndex("PageDown",-1,8),0)
 assert.equal(sessionIndex("Digit8",0,8),7)
 assert.equal(sessionIndex("Digit8",0,7),-1)
 assert.equal(sessionIndex("PageUp",-1,0),-1)
})
test("grouping preserves first-seen order without reordering tabs",()=>{
 const tabs=[{group:"CLI"},{group:"__proto__"},{group:"CLI"}]
 assert.deepEqual(sessionGroups(tabs),[["CLI",[tabs[0],tabs[2]]],["__proto__",[tabs[1]]]])
})
test("terminal preferences reject malformed values",()=>{
 assert.equal(decodeDesk('{"cursor":"bar","spacing":15}').cursor,"bar")
 assert.equal(decodeDesk('{"spacing":15}').spacing,15)
 assert.deepEqual(decodeDesk('{"cursor":"hidden","spacing":99,"reader":1,"blink":"false"}'),defaults)
})

test("multi-word profile search includes metadata and all matches",()=>{
 const profiles=Array.from({length:130},(_,i)=>({label:"Router "+i,kind:"SSH profile",detail:"lab 2222"}))
 assert.equal(searchItems(profiles,"2222 LAB ssh").length,130)
 assert.equal(searchItems(profiles,"Router 12")[0].label,"Router 12")
 assert.equal(searchItems(profiles,"2222 prod").length,0)
})
test("widget settings migrate and reject invalid booleans",()=>{
 const prefs=decodeDesk('{"showOverview":false,"toolsFirst":true,"showSessions":"no"}')
 assert.equal(prefs.showSessions,true)
 assert.equal(prefs.toolsFirst,true)
 assert.equal(prefs.showOverview,false)
})
