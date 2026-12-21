import test from "node:test"
import assert from "node:assert/strict"
import {block,formatIP,pageOf,inBlock,relationship,inventory} from "../src/network.ts"

test("IPv4 normalizes a host and handles the two special endpoint sizes",()=>{
 const a=block("192.0.2.150/26")
 assert.deepEqual([a.cidr,a.first,a.last,a.broadcast,a.mask,a.wildcard,a.usable],["192.0.2.128/26","192.0.2.129","192.0.2.190","192.0.2.191","255.255.255.192","0.0.0.63",62n])
 assert.equal(block("255.255.255.255/31").usable,2n)
 assert.equal(block("0.0.0.0").usable,1n)
 assert.equal(block("0.0.0.0/0").broadcast,"255.255.255.255")
})
test("IPv6 full space, mapped IPv4 and leftmost zero compression",()=>{
 const a=block("::/0")
 assert.equal(a.count,1n<<128n)
 assert.equal(a.last,"ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff")
 assert.equal(block("::ffff:192.0.2.1").cidr,"::ffff:c000:201/128")
 assert.equal(block("2001:0:0:1:0:0:2:3").cidr,"2001::1:0:0:2:3/128")
 for(let n=0;n<=128;n++){
  const b=block("2001:db8:abba::42/"+n)
  assert.equal(block(b.cidr).start,b.start)
  assert.equal(b.end-b.start+1n,1n<<BigInt(128-n))
  assert.ok(inBlock(b,formatIP(b.end,128)))
 }
})
test("no huge address array is built for a /0 into /128 split",()=>{
 const a=block("::/0"),p=pageOf(a,128,(1n<<125n)-1n)
 assert.equal(p.rows.length,8)
 assert.equal(p.rows.at(-1),a.last+"/128")
 assert.throws(()=>pageOf(a,128,1n<<125n))
 assert.throws(()=>pageOf(block("::/80"),64,0n))
})
test("reject malformed prefixes, ambiguous literals, scopes and hostnames",()=>{
 for(const x of ["","1.2.3","010.2.3.4","256.1.1.1","1.2.3.4/-1","::/129","::/","::1/064","::1/1/2","example.com","fe80::1%3","a::b::c",":::","1:2:3:4:5:6:7:8::"])assert.throws(()=>block(x),x)
})
test("compare ranges and exclude hostnames from offline filters",()=>{
 const a=block("10.0.0.0/8"),b=block("10.0.2.0/24")
 assert.equal(relationship(a,b),"Contains comparison")
 assert.equal(relationship(b,a),"Inside comparison")
 assert.equal(relationship(a,block("11.0.0.0/8")),"Disjoint")
 assert.equal(relationship(a,block("::")),"Different address families")
 assert.equal(inBlock(a,"router.example"),false)
 assert.equal(inBlock(a,"10.0.2.3"),true)
})
test("inventory uses configured links, excludes secrets and ignores ended sessions",()=>{
 const jump={name:"Gate",id:1,host:"192.0.2.1",port:22,keyPath:"private-file"}
 const target={name:"Lab",id:2,host:"10.0.0.1",port:22,route:"jump",jump:1,user:"private-name"}
 const list=[jump,target].map(profile=>({profile}))
 const rows=inventory(list,[],[{remote:{profile:jump},ended:true},{remote:{profile:target},ended:false}])
 assert.equal(rows[0].open,false)
 assert.equal(rows[1].open,true)
 assert.match(rows[1].route,/Gate/)
 assert.doesNotMatch(JSON.stringify(rows),/private-/)
 assert.equal(inventory(list.slice(1),[],[])[0].route,"Missing jump host")
})
