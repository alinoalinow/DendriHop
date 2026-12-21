export function pastePolicy(text:string){
  if (new TextEncoder().encode(text).length > 65536) return "oversize"
  return /[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(text) ? "review" : "direct"
}
export function displayPaste(text:string){
  return text.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu,
    char=>char==="\n"?"↵\n":"\\u"+char.charCodeAt(0).toString(16).padStart(4,"0"))
}
