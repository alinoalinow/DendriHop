const hidden=/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/u

export function likelySecret(text:string){
  return /-----BEGIN [\w ]*PRIVATE KEY-----|\bBearer\s+\S+|\b(?:password|passwd|token|api[_-]?key|secret|access_token|client_secret)["']?\s*[:=]\s*\S|:\/\/[^/\s:@]+:[^/\s@]+@|\b(?:gh[pousr]_|github_pat_|sk-)[\w-]{16,}/i.test(text)
}

export function pastePolicy(text:string,reviewAll=false){
  if (new TextEncoder().encode(text).length > 65536) return "oversize"
  return reviewAll || hidden.test(text) || likelySecret(text) ? "review" : "direct"
}

export function displayPaste(text:string){
  if(likelySecret(text))return "Possible credential detected. Preview hidden. Approving sends the entire original paste."
  return text.replace(new RegExp(hidden.source,"gu"),char=>{
    if(char==="\n")return "↵\n"
    const hex=char.codePointAt(0)!.toString(16)
    return hex.length>4?"\\u{"+hex+"}":"\\u"+hex.padStart(4,"0")
  })
}
