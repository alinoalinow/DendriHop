import {invoke} from "@tauri-apps/api/core"

export const initial = {
  auth:"",agentPin:"",route:"",proxyHost:"",proxyPort:8080,jump:null as number|null,
  disableMouse:false,disableAlt:false,contrast:0,lineHeight:0,
  id: null as number|null, name:"", folder:"", favorite:false,
  host:"", port:22, user:"", keyPath:"", timeout:15, authTimeout:45,
  keepalive:30, retries:3, ip:"auto", nodelay:true, tcpKeepalive:true,
  compression:false, term:"xterm-256color", pty:true, scrollback:5000,
  cursor:"block" as "block"|"bar"|"underline", blink:true, backspace:false,
  convertEol:false, fontSize:0, palette:"" as ""|"Graphite"|"Midnight"|"Paper",
  kex:"", cipher:"", hostAlgorithm:"", rekey:60, rekeyMib:1024, pin:""
}
export type Profile = typeof initial
export type Saved = {profile:Profile,stored:boolean}
export type Connection = {status:"Connected",id:number,details:{fingerprint:string,kex:string,cipher:string,key:string}}
export type Remote = {profile:Profile,details:Connection["details"]}
type Challenge = {status:"Verify",fingerprint:string}
export function connect(profile:Profile,secret:string,stored:boolean,token:number,approved:string|null=null){
  return invoke<Connection|Challenge>("connect_ssh",{profile,secret,stored,approved,token})
}
export function destination(p:Profile){
  const host=p.host.includes(":")?"["+p.host+"]":p.host
  return p.user+"@"+host+":"+p.port
}
