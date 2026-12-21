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
