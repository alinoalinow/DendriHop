export function configText(value:string){
 const text=value.replace(/\r\n?/g,"\n")
 if(!text.trim()||new TextEncoder().encode(text).length>24576||text.split("\n").length>1200||/[\p{Cc}\p{Cf}]/u.test(text.replace(/[\n\t]/g,"")))
   throw Error("Use plain text up to 24 KiB and 1,200 lines without hidden formatting.")
 return text
}

// A bounded longest common subsequence keeps inserted blocks aligned with later lines.
export function compareConfigs(before:string,after:string){
 const a=configText(before).split("\n"),b=configText(after).split("\n")
 const grid=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1))
 for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)
   grid[i][j]=a[i]===b[j]?grid[i+1][j+1]+1:Math.max(grid[i+1][j],grid[i][j+1])
 const lines:{mark:string,line:string,from:number,to:number}[]=[]
 let i=0,j=0
 while(i<a.length||j<b.length){
   if(i<a.length&&j<b.length&&a[i]===b[j])lines.push({mark:" ",line:a[i],from:++i,to:++j})
   else if(j===b.length||i<a.length&&grid[i+1][j]>=grid[i][j+1])lines.push({mark:"-",line:a[i],from:++i,to:0})
   else lines.push({mark:"+",line:b[j],from:0,to:++j})
 }
 return lines
}
function label(value:unknown,fallback:string){
 return typeof value==="string"?value.replace(/[\p{Cc}\p{Cf}]/gu,"").trim().slice(0,65)||fallback:fallback
}
export type Point={id:string,name:string,detail:string,launch?:[string,number,string,string]}
export type Graph={name:string,nodes:Point[],links:[string,string][]}
export function project(text:string):Graph{
 if(text.length>8388608)throw Error("Project exceeds 8 MiB.")
 let doc
 try{doc=JSON.parse(text)}catch{throw Error("Invalid GNS3 JSON. Choose an unpacked .gns3 file.")}
 const source=doc?.topology?.nodes,edges=doc?.topology?.links??[]
 if(!Array.isArray(source)||!source.length||source.length>1000||!Array.isArray(edges)||edges.length>4000)
   throw Error("Choose a project with 1–1,000 nodes and at most 4,000 links.")
 const name=label(doc.name,"GNS3"),ids=new Set<string>()
 const nodes:Point[]=source.map(n=>{
   const id=n?.node_id
   if(typeof id!=="string"||!id||id.length>128||ids.has(id))throw Error("Invalid or duplicate node ID.")
   ids.add(id)
   const title=label(n.name,"Node"),port=n.console
   const enabled=n.console_type==="telnet"&&Number.isInteger(port)&&port>0&&port<=65535
   return {id,name:title,detail:label(n.node_type,"Device")+(enabled?" · Telnet "+port:" · No Telnet port"),
     launch:enabled?[n.compute_id==="local"?"127.0.0.1":"",port,title,name]:undefined}
 })
 const links:[string,string][]=[]
 for(const edge of edges){
   const pair=edge?.nodes
   if(!Array.isArray(pair)||pair.length!==2||!pair.every(n=>ids.has(n?.node_id)))throw Error("Invalid project link endpoint.")
   links.push([pair[0].node_id,pair[1].node_id])
 }
 return {name,nodes,links}
}
export function routeGraph(rows:{id:string,name:string,host:string,kind:string,route:string}[]):Graph{
 const nodes:Point[]=[{id:"pc",name:"This PC",detail:"Saved paths"}],links:[string,string][]=[]
 const via=new Map<string,string>()
 for(const row of rows){
   let parent="pc"
   if(row.route!=="Direct"&&row.route!=="Local port"){
     if(!via.has(row.route)){
       const id="via-"+via.size
       via.set(row.route,id)
       nodes.push({id,name:row.route,detail:"Configured route"})
       links.push(["pc",id])
     }
     parent=via.get(row.route)!
   }
   nodes.push({id:row.id,name:row.name,detail:row.kind+" · "+row.host})
   links.push([parent,row.id])
 }
 return {name:"Saved routes",nodes,links}
}
export type Notice={when:number,message:string}
export function pushNotice(old:Notice[],message:string){
 return [{when:Date.now(),message},...old.slice(0,99)]
}
