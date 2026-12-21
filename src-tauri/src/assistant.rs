//! Explicit, one-request integrations. No model or server receives a terminal handle.
use crate::{ops::approve, session, Outcome};
use reqwest::{Client, Url};
use serde_json::{json, Value};
use std::{
    io::{BufRead, BufReader, Read, Write},
    os::windows::process::CommandExt,
    process::{Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};
use zeroize::Zeroizing;
const VERSION: &str = "2026-07-28";
const MAX: usize = 512 * 1024;
type Flag = Arc<AtomicBool>;
static ACTIVE: Mutex<Option<Flag>> = Mutex::new(None);
struct Busy;
impl Drop for Busy {
    fn drop(&mut self) {
        *ACTIVE.lock().unwrap() = None
    }
}
#[tauri::command]
pub fn cancel_assistant() {
    if let Some(flag) = ACTIVE.lock().unwrap().as_ref() {
        flag.store(true, Ordering::Release)
    }
}
fn check_label(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 128
        && s.bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
}
fn endpoint(s: &str) -> Outcome<Url> {
    let u = Url::parse(s).map_err(|_| "Invalid MCP URL")?;
    if u.host_str().is_none()
        || !u.username().is_empty()
        || u.password().is_some()
        || u.query().is_some()
        || u.fragment().is_some()
        || s.len() > 512
        || !(u.scheme() == "https"
            || u.scheme() == "http" && matches!(u.host_str(), Some("127.0.0.1" | "[::1]")))
    {
        return Err(
            "Use HTTPS or HTTP on literal loopback without credentials, query or fragment".into(),
        );
    }
    Ok(u)
}
fn validate_request(url: &Url, token: &str, payload: &Value) -> Outcome<()> {
    if !token.is_empty()
        && (url.scheme() != "https" || !token.bytes().all(|c| c.is_ascii_graphic()))
    {
        return Err("Bearer credentials require HTTPS and printable ASCII without spaces".into());
    }
    // Check decoded JSON too, since escaped Unicode can change the native preview.
    if payload
        .to_string()
        .chars()
        .any(|c| matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'|'\u{200e}'|'\u{200f}'))
    {
        return Err("Remove direction controls before approval".into());
    }
    Ok(())
}
fn rpc(method: &str, name: &str, body: &str) -> Outcome<Value> {
    let mut params = json!({"_meta":{"io.modelcontextprotocol/protocolVersion":VERSION,"io.modelcontextprotocol/clientInfo":{"name":"DendriHop","version":env!("CARGO_PKG_VERSION")},"io.modelcontextprotocol/clientCapabilities":{}}});
    match method {
        "tools/list" | "prompts/list" | "resources/list" | "server/discover" => {}
        "tools/call" if check_label(name) => {
            let args: Value = serde_json::from_str(body).map_err(|_| "Invalid JSON arguments")?;
            if !args.is_object() {
                return Err("Use an object for arguments".into());
            }
            params["name"] = json!(name);
            params["arguments"] = args;
        }
        "resources/read"
            if !name.is_empty()
                && name.len() <= 256
                && name.bytes().all(|b| b.is_ascii_graphic()) =>
        {
            params["uri"] = json!(name)
        }
        _ => return Err("Unsupported MCP request or invalid name".into()),
    }
    Ok(json!({"jsonrpc":"2.0","id":1,"method":method,"params":params}))
}
fn result(v: Value) -> Outcome<String> {
    if v["jsonrpc"] != "2.0" || v["id"] != 1 {
        return Err("Unexpected JSON-RPC response".into());
    }
    if let Some(err) = v.get("error") {
        return Err(format!("MCP error {}", err));
    }
    serde_json::to_string_pretty(v.get("result").ok_or("Missing MCP result")?)
        .map_err(|e| e.to_string())
}
fn trusted_executable(path: &std::path::Path) -> Outcome<(std::fs::File, String)> {
    use sha2::{Digest, Sha256};
    use std::os::windows::fs::OpenOptionsExt;
    use windows_sys::Win32::Storage::FileSystem::{GetDriveTypeW, FILE_SHARE_READ};
    let Some(std::path::Component::Prefix(prefix)) = path.components().next() else {
        return Err("Select a local executable".into());
    };
    let std::path::Prefix::Disk(letter) = prefix.kind() else {
        return Err("Network and device paths are disabled".into());
    };
    let root = [letter as u16, 58, 92, 0];
    if !path.is_absolute()
        || unsafe { GetDriveTypeW(root.as_ptr()) } != 3
        || path.extension().and_then(|v| v.to_str()) != Some("exe")
        || path
            .to_string_lossy()
            .chars()
            .any(|c| c.is_control() || matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))
    {
        return Err("Select an .exe on a fixed local drive".into());
    }
    let mut file = std::fs::OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ)
        .open(path)
        .map_err(|_| "Cannot lock executable for review")?;
    if file.metadata().map_err(|_| "Cannot read executable")?.len() > 512 * 1024 * 1024 {
        return Err("Executable exceeds 512 MiB".into());
    }
    let mut sha = Sha256::new();
    let canonical = file.metadata().map_err(|_| "Cannot check file")?;
    if !canonical.is_file() {
        return Err("Expected a file".into());
    }
    let actual = std::fs::canonicalize(path).map_err(|_| "Cannot resolve executable")?;
    if actual.to_string_lossy().strip_prefix(r"\\?\") != Some(path.to_string_lossy().as_ref()) {
        return Err("Choose the original executable, without links or path aliases".into());
    }
    let mut buffer = [0; 65536];
    loop {
        let n = file
            .read(&mut buffer)
            .map_err(|_| "Cannot hash executable")?;
        if n == 0 {
            break;
        }
        sha.update(&buffer[..n]);
    }
    Ok((
        file,
        sha.finalize().iter().map(|b| format!("{b:02x}")).collect(),
    ))
}
fn stdio(mut cmd: Command, request: Value, stop: Flag) -> Outcome<String> {
    let mut child = cmd
        .creation_flags(0x08000000)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "Could not launch MCP server")?;
    let _job = session::attach(child.id()).map_err(|e| {
        let _ = child.kill();
        e
    })?;
    let mut writer = child.stdin.take().unwrap();
    let reader = child.stdout.take().unwrap();
    let (send, recv) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let read = || -> Outcome<String> {
            writeln!(writer, "{request}").map_err(|_| "MCP input closed")?;
            let stream = BufReader::new(reader.take(MAX as u64));
            for line in stream.lines().take(128) {
                let msg: Value = serde_json::from_str(&line.map_err(|_| "Invalid MCP stream")?)
                    .map_err(|_| "Invalid MCP JSON")?;
                if msg.get("id").is_some() {
                    return result(msg);
                }
            }
            Err("Missing MCP reply or response limit reached".into())
        };
        let _ = send.send(read());
    });
    let time = Instant::now();
    loop {
        if stop.load(Ordering::Acquire) {
            return Err("Cancelled".into());
        }
        if time.elapsed() > Duration::from_secs(30) {
            return Err("MCP timeout".into());
        }
        match recv.recv_timeout(Duration::from_millis(80)) {
            Ok(v) => return v,
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => return Err("MCP closed".into()),
            _ => {}
        }
    }
}
fn event(v: Value, gpt: bool, emit: &mut impl FnMut(String)) -> Outcome<Option<String>> {
    if !gpt {
        return if v.get("id").is_some() {
            result(v).map(Some)
        } else {
            Ok(None)
        };
    }
    match v["type"].as_str() {
        Some("response.output_text.delta") => {
            emit(v["delta"].as_str().ok_or("Invalid text delta")?.to_owned())
        }
        Some("response.completed") => return Ok(Some(String::new())),
        Some("error" | "response.failed" | "response.incomplete") => {
            return Err("Response failed or incomplete".into())
        }
        _ => {}
    }
    Ok(None)
}
async fn receive(
    mut response: reqwest::Response,
    gpt: bool,
    mut emit: impl FnMut(String),
) -> Outcome<String> {
    if !response.status().is_success() {
        return Err(format!("Server returned HTTP {}", response.status()));
    }
    let sse = response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .starts_with("text/event-stream");
    let mut data = Vec::new();
    let mut size = 0;
    while let Some(part) = response
        .chunk()
        .await
        .map_err(|_| "Connection interrupted")?
    {
        size += part.len();
        if size > MAX {
            return Err("Response exceeds 512 KiB".into());
        }
        data.extend_from_slice(&part);
        if sse {
            while let Some(i) = data.iter().position(|&b| b == b'\n') {
                let line: Vec<_> = data.drain(..=i).collect();
                if let Some(json) = line.strip_prefix(b"data:") {
                    let v = serde_json::from_slice(json).map_err(|_| "Invalid stream event")?;
                    if let Some(s) = event(v, gpt, &mut emit)? {
                        return Ok(s);
                    }
                }
            }
        }
    }
    if sse || gpt {
        return Err("Stream ended before completion".into());
    }
    result(serde_json::from_slice(&data).map_err(|_| "Invalid MCP response")?)
}
async fn confirm(text: String) -> Outcome<()> {
    tauri::async_runtime::spawn_blocking(move || approve(&text))
        .await
        .map_err(|e| e.to_string())?
}
#[derive(serde::Deserialize)]
pub struct Query {
    mode: String,
    method: String,
    name: String,
    body: String,
    url: String,
    token: String,
}
#[tauri::command]
pub async fn ask(query: Query, updates: tauri::ipc::Channel<String>) -> Outcome<String> {
    let stop = Flag::default();
    {
        let mut job = ACTIVE.lock().unwrap();
        if job.is_some() {
            return Err("Request already running".into());
        }
        *job = Some(stop.clone());
    }
    let _busy = Busy;
    let Query {
        mode,
        method,
        name,
        body,
        url,
        token,
    } = query;
    let token = Zeroizing::new(token);
    if body
        .chars()
        .any(|c| matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))
    {
        return Err("Remove direction overrides before review".into());
    }
    if body.len() > 4096 || body.contains('\0') || token.len() > 4096 {
        return Err("Input too long or contains NUL".into());
    }
    let gpt = mode == "GPT";
    let payload = if gpt {
        if !check_label(&name) || body.trim().is_empty() || token.is_empty() {
            return Err("Provide a model ID, API key and prompt".into());
        }
        json!({"model":name,"input":body,"stream":true,"store":false,"max_output_tokens":1200})
    } else {
        rpc(&method, &name, &body)?
    };
    if mode == "stdio" {
        validate_request(&endpoint("http://127.0.0.1")?, &token, &payload)?;
        return tauri::async_runtime::spawn_blocking(move||{
 let path=rfd::FileDialog::new().set_title("Choose a trusted local MCP server").add_filter("Windows executable",&["exe"]).pick_file().ok_or("Cancelled")?;
 if !matches!(path.components().next(),Some(std::path::Component::Prefix(p)) if matches!(p.kind(),std::path::Prefix::Disk(_)))||path.extension().and_then(|p|p.to_str())!=Some("exe"){return Err("Choose a local .exe".into())}
 let (_guard,hash)=trusted_executable(&path)?;
 approve(&format!("Launch {} as your Windows user? This program has full user access. Compare this SHA-256 with a trusted source.\n{}\n\n{}",path.display(),hash,payload))?;
 if stop.load(Ordering::Acquire){return Err("Cancelled".into())}
 let mut c=Command::new(path);
 c.env_clear().current_dir(session::system_directory()?);
 for key in ["SystemRoot","TEMP","TMP"]{if let Some(v)=std::env::var_os(key){c.env(key,v);}}
 stdio(c,payload,stop)
 }).await.map_err(|e|e.to_string())?;
    }
    let url = match mode.as_str() {
        "GPT" => endpoint("https://api.openai.com/v1/responses")?,
        "HTTP" => endpoint(&url)?,
        _ => return Err("Unknown transport".into()),
    };
    validate_request(&url, &token, &payload)?;
    confirm(format!(
        "Send to {url}{}?\n\n{payload}",
        if token.is_empty() {
            ""
        } else {
            " with the supplied bearer credential"
        }
    ))
    .await?;
    if stop.load(Ordering::Acquire) {
        return Err("Cancelled".into());
    }
    let client = Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|_| "HTTPS unavailable")?;
    let mut req = client
        .post(url)
        .json(&payload)
        .header("Accept", "application/json, text/event-stream");
    if !token.is_empty() {
        req = req.bearer_auth(token.as_str())
    }
    if !gpt {
        req = req
            .header("MCP-Protocol-Version", VERSION)
            .header("Mcp-Method", &method);
        if matches!(method.as_str(), "resources/read" | "tools/call") {
            req = req.header("Mcp-Name", &name)
        }
    }
    tokio::select! {
    res=async{let response=req.send().await.map_err(|_|"Request failed. Check URL, certificate and connectivity.")?;
    receive(response,gpt,|delta|{let _=updates.send(delta);}).await}=>res,
    _=async{while !stop.load(Ordering::Acquire){tokio::time::sleep(Duration::from_millis(100)).await}}=>Err("Cancelled".into())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn fingerprint_and_lock() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("fixture.exe");
        std::fs::write(&path, b"abc").unwrap();
        // Windows CI can provide TEMP as a short path. Review the original file.
        let resolved = std::fs::canonicalize(&path).unwrap();
        let original = resolved.to_str().unwrap().strip_prefix(r"\\?\").unwrap();
        if original != path.to_str().unwrap() {
            assert!(trusted_executable(&path).is_err());
        }
        let path = std::path::PathBuf::from(original);
        let (guard, hash) = trusted_executable(&path).unwrap();
        assert_eq!(
            hash,
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert!(std::fs::write(&path, b"changed").is_err());
        drop(guard);
        std::fs::write(&path, b"changed").unwrap()
    }
    #[test]
    fn rejects_nonlocal_servers() {
        for value in [
            r"\\example.invalid\share\server.exe",
            "relative.exe",
            r"\\?\C:\server.exe",
        ] {
            assert!(trusted_executable(std::path::Path::new(value)).is_err())
        }
    }
    #[test]
    fn boundaries() {
        let local = endpoint("http://127.0.0.1/mcp").unwrap();
        assert!(validate_request(&local, "secret", &json!({})).is_err());
        let safe = endpoint("https://example.org/mcp").unwrap();
        assert!(validate_request(&safe, "credential", &json!({})).is_ok());
        let hidden = rpc("tools/call", "test", r#"{"value":"\u202e"}"#).unwrap();
        assert!(validate_request(&safe, "", &hidden).is_err());
        for u in [
            "file:///a",
            "http://host",
            "https://user:pass@example.org",
            "https://host/#x",
            "https://host/?key=x",
        ] {
            assert!(endpoint(u).is_err())
        }
        assert!(endpoint("http://127.0.0.1:8000/mcp").is_ok());
        assert!(rpc("shell", "", "").is_err());
        assert!(rpc("tools/call", "ok", "[]").is_err());
        assert!(result(json!({"id":2,"jsonrpc":"2.0","result":{}})).is_err());
    }
    #[tokio::test]
    async fn streams() {
        for gpt in [true, false] {
            let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            let addr = listener.local_addr().unwrap();
            std::thread::spawn(move || {
                let (mut socket, _) = listener.accept().unwrap();
                let mut buf = [0; 4096];
                let _ = socket.read(&mut buf);
                let (mime, body) = if gpt {
                    ("text/event-stream","data: {\"type\":\"response.output_text.delta\",\"delta\":\"test\"}\n\ndata: {\"type\":\"response.completed\"}\n\n")
                } else {
                    (
                        "application/json",
                        "{\"id\":1,\"jsonrpc\":\"2.0\",\"result\":{\"tools\":[]}}",
                    )
                };
                write!(
                    socket,
                    "HTTP/1.1 200 OK\r\nContent-Type: {mime}\r\nContent-Length: {}\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
            });
            let r = Client::builder()
                .no_proxy()
                .build()
                .unwrap()
                .get(format!("http://{addr}"))
                .send()
                .await
                .unwrap();
            let mut text = String::new();
            let out = receive(r, gpt, |v| text += &v).await.unwrap();
            if gpt {
                assert_eq!(text, "test")
            } else {
                assert!(out.contains("tools"))
            }
        }
    }
    #[test]
    fn stdio_fixture() {
        let mut c = Command::new(
            session::system_directory()
                .unwrap()
                .join(r"WindowsPowerShell\v1.0\powershell.exe"),
        );
        c.args(["-NoProfile","-NonInteractive","-Command",r#"$r=[Console]::ReadLine()|ConvertFrom-Json; if($r.method -eq 'tools/list'){'{"jsonrpc":"2.0","id":1,"result":{"tools":[]}}'}"#]);
        assert!(
            stdio(c, rpc("tools/list", "", "").unwrap(), Flag::default())
                .unwrap()
                .contains("tools")
        )
    }
}
