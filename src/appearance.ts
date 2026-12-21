export type Shell = "cmd"|"powershell"
export const names = {cmd:"Command Prompt",powershell:"PowerShell",ssh:"SSH",console:"Console"}
export const themes = {
  Graphite:{background:"#0d1114",foreground:"#dae4e6",cursor:"#54dfbd"},
  Midnight:{background:"#11162c",foreground:"#e2e8ff",cursor:"#91b2ff"},
  Paper:{background:"#f7f5ef",foreground:"#26333a",cursor:"#087460"}
}
export type Prefs = {size:number,font:string,palette:keyof typeof themes,width:number}
