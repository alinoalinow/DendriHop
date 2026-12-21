use crate::{session, Outcome, Registry, Terminal};
use rusqlite::{
    hooks::{AuthAction::*, AuthContext, Authorization},
    limits::Limit,
    Connection, OpenFlags,
};
use std::{
    io::Read,
    os::windows::process::CommandExt,
    path::PathBuf,
    process::{Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};
const CAP: usize = 131072;
type Stop = Arc<AtomicBool>;
static ACTIVE: Mutex<Option<Stop>> = Mutex::new(None);
static LAST: Mutex<Option<Instant>> = Mutex::new(None);
#[derive(serde::Deserialize, Default)]
pub struct Request {
    action: String,
    target: String,
    context: String,
    namespace: String,
    port: u16,
}
fn check(s: &str) -> Outcome<&str> {
    if s.len() > 253
        || !s.starts_with(|c: char| c.is_ascii_alphanumeric())
        || !s
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
    {
        return Err("Use a single host or resource name without flags or spaces".into());
    }
    Ok(s)
}
fn exe(name: &str) -> Outcome<PathBuf> {
    std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default())
        .filter(|p| p.is_absolute())
        .map(|p| p.join(name))
        .find(|p| p.is_file())
        .ok_or(format!(
            "Install {name} and add it to PATH, then restart DendriHop."
        ))
}
pub(crate) fn approve(detail: &str) -> Outcome<()> {
    if rfd::MessageDialog::new()
        .set_title("DendriHop · Review operation")
        .set_description(detail)
        .set_buttons(rfd::MessageButtons::YesNo)
        .show()
        == rfd::MessageDialogResult::Yes
    {
        Ok(())
    } else {
        Err("Cancelled".into())
    }
}
fn drain(mut pipe: impl Read + Send + 'static) -> thread::JoinHandle<Vec<u8>> {
    thread::spawn(move || {
        let mut result = Vec::new();
        let _ = pipe.by_ref().take(CAP as u64).read_to_end(&mut result);
        if result.len() == CAP {
            result.extend_from_slice(b"\n[Output limited]");
            let _ = std::io::copy(&mut pipe, &mut std::io::sink());
        }
        result
    })
}
fn run(c: &mut Command, stop: Stop) -> Outcome<String> {
    run_with_limit(c, stop, 30)
}
pub(crate) fn run_with_limit(c: &mut Command, stop: Stop, seconds: u64) -> Outcome<String> {
    if stop.load(Ordering::Relaxed) {
        return Err("Cancelled".into());
    }
    let mut child = c
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(0x08000000)
        .spawn()
        .map_err(|e| e.to_string())?;
    let job = session::attach(child.id());
    if job.is_err() && child.try_wait().ok().flatten().is_none() {
        let _ = child.kill();
        return Err("Cannot isolate tool process".into());
    }
    let a = drain(child.stdout.take().unwrap());
    let b = drain(child.stderr.take().unwrap());
    let start = Instant::now();
    let status = loop {
        if let Some(s) = child.try_wait().map_err(|e| e.to_string())? {
            break s;
        }
        if stop.load(Ordering::Relaxed) || start.elapsed() > Duration::from_secs(seconds) {
            let _ = child.kill();
            return Err(if stop.load(Ordering::Relaxed) {
                "Cancelled"
            } else {
                "Operation timed out"
            }
            .into());
        }
        thread::sleep(Duration::from_millis(60))
    };
    drop(job);
    let mut out = a.join().unwrap_or_default();
    out.extend(b.join().unwrap_or_default());
    let text = String::from_utf8_lossy(&out).into_owned();
    if status.success() {
        Ok(if text.is_empty() {
            "Completed without output".into()
        } else {
            text
        })
    } else {
        Err(format!("{status}\n{text}"))
    }
}
fn database(mut db: Connection, sql: &str, write: bool, stop: Stop) -> rusqlite::Result<String> {
    db.execute_batch("PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON;")?;
    db.set_limit(Limit::SQLITE_LIMIT_LENGTH, 2_000_000)?;
    db.set_limit(Limit::SQLITE_LIMIT_ATTACHED, 0)?;
    let start = Instant::now();
    db.progress_handler(
        2000,
        Some(move || stop.load(Ordering::Relaxed) || start.elapsed() > Duration::from_secs(5)),
    )?;
    db.authorizer(Some(move |a: AuthContext<'_>| match a.action {
        rusqlite::hooks::AuthAction::Read { .. } | Select | Recursive | Function { .. } => {
            Authorization::Allow
        }
        Insert { .. } | Update { .. } | Delete { .. } if write => Authorization::Allow,
        _ => Authorization::Deny,
    }))?;
    let mut stmt = db.prepare(sql)?;
    if !stmt.readonly() {
        if !write || stmt.column_count() != 0 {
            return Err(rusqlite::Error::InvalidQuery);
        }
        return Ok(format!("Changed {} rows", db.execute(sql, [])?));
    }
    let mut text = stmt.column_names().collect::<Vec<_>>().join("\t");
    let mut rows = stmt.query([])?;
    let mut n = 0;
    while let Some(row) = rows.next()? {
        n += 1;
        if n > 250 || text.len() > CAP {
            text.push_str("\n[Result limited]");
            break;
        }
        text.push('\n');
        for i in 0..row.as_ref().column_count() {
            use rusqlite::types::ValueRef::*;
            let v = match row.get_ref(i)? {
                Null => "NULL".into(),
                Integer(v) => v.to_string(),
                Real(v) => v.to_string(),
                Text(v) => String::from_utf8_lossy(v).into_owned(),
                Blob(b) => format!("[{} bytes]", b.len()),
            };
            text.extend(v.chars().take(500));
            text.push('\t');
            if text.len() > CAP {
                break;
            }
        }
    }
    Ok(text)
}
fn cluster(r: &Request) -> Outcome<Vec<&str>> {
    if r.context.is_empty()
        || r.context.starts_with('-')
        || r.context.len() > 512
        || r.context.chars().any(char::is_control)
    {
        return Err("Choose an existing kubeconfig context".into());
    }
    Ok(vec![
        "--context",
        &r.context,
        "--namespace",
        check(&r.namespace)?,
    ])
}
fn explanation(tool: &str, status: &str, model: &str) -> Outcome<String> {
    if !matches!(
        tool,
        "Ping"
            | "Trace"
            | "DNS"
            | "TCP"
            | "SSH"
            | "HTTP"
            | "HTTPS"
            | "TLS"
            | "Interfaces"
            | "Routes"
    ) || !matches!(
        status,
        "tool completed"
            | "tool failed"
            | "timeout"
            | "connection refused"
            | "certificate error"
            | "name resolution failed"
            | "HTTP client error"
            | "HTTP server error"
            | "packet loss"
    ) || model.is_empty()
        || model.len() > 100
        || !model
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._-:".contains(&b))
        || model.to_ascii_lowercase().contains("cloud")
    {
        return Err("Choose a local Ollama model and a diagnostic result".into());
    }
    Ok(format!("Windows {tool} diagnostic outcome = {status}. Briefly explain what this means, limitations and safe manual checks. Do not assume a successful tool exit proves reachability. No commands."))
}
fn execute(r: Request, stop: Stop) -> Outcome<String> {
    let a = r.action.as_str();
    let t = r.target.trim();
    if t.len() > 8192 || t.contains('\0') {
        return Err("Invalid input".into());
    }
    if a == "Explain" {
        let prompt = explanation(t, &r.context, &r.namespace)?;
        approve(&format!("Send only this prompt to Ollama on 127.0.0.1 using {}? Use a trusted local model.\n\n{prompt}",r.namespace))?;
        let mut cli = Command::new(session::system_directory()?.join("curl.exe"));
        let payload = serde_json::json!({"model":r.namespace,"prompt":prompt,"stream":false,"options":{"num_predict":250}});
        cli.args([
            "-q",
            "--noproxy",
            "*",
            "--silent",
            "--show-error",
            "--max-time",
            "28",
            "--json",
            &payload.to_string(),
            "http://127.0.0.1:11434/api/generate",
        ]);
        let raw =
            run(&mut cli, stop).map_err(|e| format!("Check your local Ollama service. {e}"))?;
        let json: serde_json::Value =
            serde_json::from_str(&raw).map_err(|_| "Invalid response from local Ollama")?;
        return json["response"]
            .as_str()
            .map(String::from)
            .ok_or("Check the installed model name in Ollama".into());
    }
    if matches!(a, "Schema" | "Query" | "Write") {
        let file = rfd::FileDialog::new()
            .set_title("Choose a trusted SQLite database")
            .pick_file()
            .ok_or("Cancelled")?;
        let write = a == "Write";
        if write {
            approve(&format!("Modify {}?\n{t}", file.display()))?
        }
        if stop.load(Ordering::Relaxed) {
            return Err("Cancelled".into());
        }
        let db = Connection::open_with_flags(
            file,
            if write {
                OpenFlags::SQLITE_OPEN_READ_WRITE
            } else {
                OpenFlags::SQLITE_OPEN_READ_ONLY
            },
        )
        .map_err(|e| e.to_string())?;
        return database(
            db,
            if a == "Schema" {
                "SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY name"
            } else {
                t
            },
            write,
            stop,
        )
        .map_err(|e| e.to_string());
    }
    let system = session::system_directory()?;
    let mut c;
    let args = match a {
        "Containers" | "Images" | "Stats" | "Logs" | "Inspect" | "Start" | "Stop" | "Restart" => {
            c = Command::new(exe("docker.exe")?);
            match a {
                "Containers" => vec!["ps", "-a"],
                "Images" => vec!["images"],
                "Stats" => vec!["stats", "--no-stream"],
                "Logs" => vec!["logs", "--tail", "100", check(t)?],
                "Inspect" => vec!["inspect", "--type", "container", check(t)?],
                _ => {
                    check(t)?;
                    approve(&format!(
                        "{a} container {t} using the active Docker endpoint?"
                    ))?;
                    vec![
                        if a == "Start" {
                            "start"
                        } else if a == "Stop" {
                            "stop"
                        } else {
                            "restart"
                        },
                        t,
                    ]
                }
            }
        }
        "Contexts" | "Namespaces" | "Pods" | "Services" | "Deployments" | "Pod logs"
        | "Manifest" | "Rollout restart" => {
            c = Command::new(exe("kubectl.exe")?);
            if a == "Contexts" {
                vec!["config", "get-contexts"]
            } else {
                let mut v = cluster(&r)?;
                v.extend(match a {
                    "Namespaces" => vec!["get", "namespaces"],
                    "Pods" => vec!["get", "pods", "-o", "wide"],
                    "Services" => vec!["get", "services"],
                    "Deployments" => vec!["get", "deployments"],
                    "Pod logs" => vec!["logs", "--tail=100", check(t)?],
                    "Manifest" => vec!["get", "deployment", check(t)?, "-o", "yaml"],
                    _ => {
                        check(t)?;
                        approve(&format!(
                            "Restart deployment {t} in {} / {}?",
                            r.context, r.namespace
                        ))?;
                        vec!["rollout", "restart", "deployment", t]
                    }
                });
                v
            }
        }
        "AWS" => {
            c = Command::new(exe("aws.exe")?);
            vec![
                "ec2",
                "describe-instances",
                "--query",
                "Reservations[].Instances[].[InstanceId,State.Name,InstanceType]",
                "--output",
                "table",
                "--no-cli-pager",
            ]
        }
        "Azure" | "Google Cloud" => {
            c = Command::new(system.join(r"WindowsPowerShell\v1.0\powershell.exe"));
            c.env(
                "DH_CLI",
                exe(if a == "Azure" { "az.cmd" } else { "gcloud.cmd" })?,
            );
            vec![
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                if a == "Azure" {
                    "& $env:DH_CLI vm list --output table; exit $LASTEXITCODE"
                } else {
                    "& $env:DH_CLI compute instances list --quiet; exit $LASTEXITCODE"
                },
            ]
        }
        "Status" | "Branches" | "History" | "Diff" | "Pull" | "Push" | "Checkout"
        | "Commit staged" => {
            c = Command::new(exe("git.exe")?);
            let folder = rfd::FileDialog::new()
                .set_title("Choose a trusted repository")
                .pick_folder()
                .ok_or("Cancelled")?;
            if !folder.join(".git").exists() {
                return Err("Choose a Git repository root".into());
            }
            c.current_dir(&folder)
                .env("GIT_TERMINAL_PROMPT", "0")
                .env("GIT_OPTIONAL_LOCKS", "0")
                .args([
                    "--no-pager",
                    "-c",
                    "credential.interactive=false",
                    "-c",
                    "core.fsmonitor=false",
                ]);
            if matches!(a, "Pull" | "Push" | "Checkout" | "Commit staged") {
                approve(&format!(
                    "{a} in {} using configured remotes and hooks?\n{t}",
                    folder.display()
                ))?
            }
            match a {
                "Status" => vec!["status", "-sb"],
                "Branches" => vec!["branch", "-av"],
                "History" => vec!["log", "-30", "--oneline"],
                "Diff" => vec!["diff", "--no-ext-diff", "--no-textconv", "HEAD"],
                "Pull" => vec!["pull", "--ff-only"],
                "Push" => vec!["push"],
                "Checkout" => {
                    if t.split('/').any(|p| check(p).is_err()) {
                        return Err("Invalid local branch".into());
                    }
                    vec!["switch", "--no-guess", t]
                }
                _ => vec!["commit", "-m", t],
            }
        }
        "Interfaces" => {
            c = Command::new(system.join("ipconfig.exe"));
            vec![]
        }
        "Routes" => {
            c = Command::new(system.join("route.exe"));
            vec!["print"]
        }
        "Ping" | "Trace" | "DNS" | "TCP" | "SSH" | "HTTP" | "HTTPS" | "TLS" => {
            if t.parse::<std::net::IpAddr>().is_err() {
                check(t)?;
            }
            if r.port == 0 {
                return Err("Invalid port".into());
            }
            match a {
                "Ping" => {
                    c = Command::new(system.join("ping.exe"));
                    vec!["-n", "3", "-w", "1500", t]
                }
                "Trace" => {
                    c = Command::new(system.join("tracert.exe"));
                    vec!["-d", "-h", "18", "-w", "400", t]
                }
                "DNS" => {
                    c = Command::new(system.join("nslookup.exe"));
                    vec![t]
                }
                "HTTP" | "HTTPS" | "TLS" => {
                    c = Command::new(system.join("curl.exe"));
                    let host = if t.contains(':') {
                        format!("[{t}]")
                    } else {
                        t.into()
                    };
                    c.args([
                        "-q",
                        "--silent",
                        "--show-error",
                        "--max-time",
                        "10",
                        "--head",
                    ]);
                    if a == "TLS" {
                        c.args(["--write-out", "%{certs}"]);
                    }
                    c.arg(format!(
                        "{}://{host}:{}/",
                        if a == "HTTP" { "http" } else { "https" },
                        r.port
                    ));
                    vec![]
                }
                _ => {
                    c = Command::new(system.join(r"WindowsPowerShell\v1.0\powershell.exe"));
                    c.env("DH_HOST", t)
                        .env("DH_PORT", r.port.to_string())
                        .env("DH_CHECK", a);
                    vec![
                        "-NoProfile",
                        "-NonInteractive",
                        "-Command",
                        include_str!("probe.ps1"),
                    ]
                }
            }
        }
        _ => return Err("Unsupported operation".into()),
    };
    run(c.args(args), stop)
}
#[tauri::command]
pub fn cancel_operation() {
    if let Some(stop) = ACTIVE.lock().unwrap().as_ref() {
        stop.store(true, Ordering::Relaxed)
    }
}
#[tauri::command]
pub async fn operate(request: Request) -> Outcome<String> {
    let stop = Stop::default();
    {
        let mut active = ACTIVE.lock().unwrap();
        let mut last = LAST.lock().unwrap();
        if active.is_some() || last.is_some_and(|v| v.elapsed() < Duration::from_secs(1)) {
            return Err("Wait for the current operation or retry in one second".into());
        }
        *active = Some(stop.clone());
        *last = Some(Instant::now());
    }
    let result = tauri::async_runtime::spawn_blocking(move || execute(request, stop)).await;
    *ACTIVE.lock().unwrap() = None;
    result.map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn tool_terminal(request: Request, tabs: Registry) -> Outcome<u32> {
    let name = check(&request.target)?;
    let (bin, args) = match request.action.as_str() {
        "Container shell" => ("docker.exe", vec!["exec", "-it", name, "/bin/sh"]),
        "Pod shell" => {
            let mut args = cluster(&request)?;
            args.extend(["exec", "-it", name, "--", "/bin/sh"]);
            ("kubectl.exe", args)
        }
        _ => return Err("Unsupported terminal".into()),
    };
    let mut cmd = portable_pty::CommandBuilder::new(exe(bin)?);
    approve(&format!(
        "Allow interactive shell via {bin} {}?",
        args.join(" ")
    ))?;
    cmd.args(args);
    let session = session::Session::command(cmd, session::dimensions(90, 30)?)?;
    tabs.lock().unwrap().insert(Terminal::Local(session))
}

#[tauri::command]
pub async fn save_report(text: String, workspace: Option<bool>) -> Outcome<()> {
    if text.len() > 32_000_000 {
        return Err("Report too large".into());
    }
    let backup = workspace.unwrap_or(false);
    let (name, ext) = if backup {
        if text.len() > 1048576 || !text.starts_with("{\"format\":\"DendriHop-1\",") {
            return Err("Invalid workspace backup".into());
        }
        ("DendriHop-workspaces.json", "json")
    } else {
        ("DendriHop-report.txt", "txt")
    };
    let file = rfd::AsyncFileDialog::new()
        .set_file_name(name)
        .save_file()
        .await
        .ok_or("Cancelled")?;
    if file.path().extension().and_then(|v| v.to_str()) != Some(ext) {
        return Err(format!("Use a .{ext} file"));
    }
    file.write(text.as_bytes()).await.map_err(|e| e.to_string())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn boundaries() {
        assert!(explanation("TCP", "timeout", "local:1").is_ok());
        assert!(explanation("TCP", "secret data", "local").is_err());
        assert!(explanation("Git", "tool completed", "local").is_err());
        for s in ["-n", "host & echo", "x,y", "a/b", "a\nb", "*.example", ""] {
            assert!(check(s).is_err())
        }
        assert!(check("127.0.0.1").is_ok());
        assert!(execute(
            Request {
                action: "cmd".into(),
                ..Default::default()
            },
            Stop::default()
        )
        .is_err())
    }
    #[test]
    fn sqlite_policy() {
        for s in [
            "attach ':memory:' as other",
            "pragma user_version=9",
            "delete from x",
            "create table y(y)",
            "vacuum into 'bad'",
        ] {
            let db = Connection::open_in_memory().unwrap();
            db.execute_batch("create table x(x)").unwrap();
            assert!(database(db, s, false, Stop::default()).is_err(), "{s}")
        }
        let db = Connection::open_in_memory().unwrap();
        assert!(database(db, "select 123", false, Stop::default())
            .unwrap()
            .contains("123"));
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch("create table x(x)").unwrap();
        assert!(
            database(db, "insert into x values(1)", true, Stop::default())
                .unwrap()
                .contains("1 rows")
        )
    }
    #[test]
    fn local_ssh_banner() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        thread::spawn(move || {
            use std::io::Write;
            listener
                .accept()
                .unwrap()
                .0
                .write_all(b"SSH-2.0-Fixture\r\n")
                .unwrap()
        });
        let out = execute(
            Request {
                action: "SSH".into(),
                target: "127.0.0.1".into(),
                port,
                ..Default::default()
            },
            Stop::default(),
        )
        .unwrap();
        assert!(out.contains("SSH-2.0-Fixture"))
    }
    #[test]
    fn cancellation() {
        let stop = Stop::default();
        stop.store(true, Ordering::Relaxed);
        assert_eq!(
            execute(
                Request {
                    action: "Ping".into(),
                    target: "127.0.0.1".into(),
                    port: 80,
                    ..Default::default()
                },
                stop
            )
            .unwrap_err(),
            "Cancelled"
        )
    }
}
