import test from "node:test"
import assert from "node:assert/strict"
import {pastePolicy, displayPaste} from "../src/security.ts"
test("plain text passes and control characters require review",()=>{
  assert.equal(pastePolicy("hello 世界"),"direct")
  for(const sample of ["one\ntwo","cmd\r","\x1b]52;","x\u202e","a\0b","\t"]){
    assert.equal(pastePolicy(sample),"review")
    assert.notEqual(displayPaste(sample),sample)
  }
  assert.equal(pastePolicy("界".repeat(22000)),"oversize")
})
test("strict review and invisible formatting never bypass size limits",()=>{
 assert.equal(pastePolicy("hello",true),"review")
 assert.equal(pastePolicy("x".repeat(65537),true),"oversize")
 for(const c of ["\u200b","\u00ad","\u{e0001}","\u034f"]){
   assert.equal(pastePolicy(c),"review")
   assert.ok(displayPaste(c).startsWith("\\u"))
 }
})
test("credential-like pastes require approval without revealing the original",()=>{
 for(const s of ["token=fixture","Bearer fixture","-----BEGIN OPENSSH PRIVATE KEY-----","ssh://alice:fixture@example.invalid"]){
   assert.equal(pastePolicy(s),"review")
   assert.ok(displayPaste(s).includes("Preview hidden"))
   assert.ok(!displayPaste(s).includes(s))
 }
})
