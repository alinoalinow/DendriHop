#![windows_subsystem = "windows"]
mod assistant;
mod configs;
mod console;
mod gns3;
mod journal;
mod ops;
mod profiles;
mod putty;
mod session;
mod ssh;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use session::{dimensions, Outcome, Session};
use std::{collections::HashMap, sync::Mutex};
use tauri::{Manager, State};

enum Terminal {
    Local(Session),
    Console(console::Console),
    Ssh(ssh::Remote),
}
#[derive(Default)]
struct Tabs {
    last: u32,
    sessions: HashMap<u32, Terminal>,
}
type Registry<'a> = State<'a, Mutex<Tabs>>;
impl Tabs {
    fn get(&mut self, id: u32) -> Outcome<&mut Terminal> {
        self.sessions.get_mut(&id).ok_or("Session closed".into())
    }
    fn insert(&mut self, session: Terminal) -> Outcome<u32> {
        if self.sessions.len() >= 8 {
            return Err("Close a tab before opening another.".into());
        }
        self.last = self.last.checked_add(1).ok_or("Restart required")?;
        self.sessions.insert(self.last, session);
        Ok(self.last)
    }
}
#[tauri::command]
fn launch(shell: String, cols: u16, rows: u16, tabs: Registry) -> Outcome<u32> {
    let mut tabs = tabs.lock().unwrap();
    if tabs.sessions.len() >= 8 {
        return Err("Close a tab before opening another.".into());
    }
    let session = Session::open(&shell, dimensions(cols, rows)?)?;
    tabs.insert(Terminal::Local(session))
}
#[tauri::command]
fn input(id: u32, data: String, tabs: Registry) -> Outcome<()> {
    match tabs.lock().unwrap().get(id)? {
        Terminal::Console(c) => c.input(data.into_bytes()),
        Terminal::Local(s) => s.write(data),
        Terminal::Ssh(s) => s.input(data),
    }
}
#[tauri::command]
fn output(id: u32, tabs: Registry) -> Outcome<Option<Vec<u8>>> {
    Ok(match tabs.lock().unwrap().get(id)? {
        Terminal::Console(c) => c.read(),
        Terminal::Local(s) => s.read(),
        Terminal::Ssh(s) => s.read(),
    })
}
// Binary frames avoid one JSON number per terminal byte. An empty frame means EOF.
// Every live frame ends with a marker, including otherwise empty idle reads.
#[tauri::command]
fn terminal_frame(id: u32, tabs: Registry) -> Outcome<tauri::ipc::Response> {
    let mut data = match output(id, tabs)? {
        Some(bytes) => bytes,
        None => return Ok(tauri::ipc::Response::new(Vec::<u8>::new())),
    };
    data.push(1);
    Ok(tauri::ipc::Response::new(data))
}
#[tauri::command]
fn resize(id: u32, cols: u16, rows: u16, tabs: Registry) -> Outcome<()> {
    let size = dimensions(cols, rows)?;
    match tabs.lock().unwrap().get(id)? {
        Terminal::Console(_) => Ok(()),
        Terminal::Local(s) => s.master.resize(size).map_err(|e| e.to_string()),
        Terminal::Ssh(s) => s.resize(cols, rows),
    }
}
#[tauri::command]
fn finish(id: u32, tabs: Registry) -> Outcome<()> {
    let session = tabs
        .lock()
        .unwrap()
        .sessions
        .remove(&id)
        .ok_or("Session already closed")?;
    std::thread::spawn(move || drop(session));
    Ok(())
}

#[derive(Serialize, Deserialize, PartialEq, Debug)]
#[serde(deny_unknown_fields)]
struct Preferences {
    size: u8,
    font: String,
    palette: String,
    width: u16,
}
fn preferences(db: &Connection, change: Option<Preferences>) -> Outcome<Preferences> {
    db.execute_batch("CREATE TABLE IF NOT EXISTS appearance(id INTEGER PRIMARY KEY CHECK(id=1),size INTEGER,font TEXT,palette TEXT,width INTEGER);
    INSERT OR IGNORE INTO appearance VALUES(1,15,'Consolas','Graphite',240);").map_err(|e|e.to_string())?;
    if let Some(p) = change {
        if !(10..=26).contains(&p.size)
            || !(180..=360).contains(&p.width)
            || !matches!(
                p.font.as_str(),
                "Consolas" | "Cascadia Mono" | "Courier New"
            )
            || !matches!(p.palette.as_str(), "Graphite" | "Midnight" | "Paper")
        {
            return Err("Invalid preferences".into());
        }
        db.execute(
            "UPDATE appearance SET size=?1,font=?2,palette=?3,width=?4 WHERE id=1",
            rusqlite::params![p.size, p.font, p.palette, p.width],
        )
        .map_err(|e| e.to_string())?;
    }
    db.query_row(
        "SELECT size,font,palette,width FROM appearance WHERE id=1",
        [],
        |row| {
            Ok(Preferences {
                size: row.get(0)?,
                font: row.get(1)?,
                palette: row.get(2)?,
                width: row.get(3)?,
            })
        },
    )
    .map_err(|e| e.to_string())
}
#[tauri::command]
fn appearance(change: Option<Preferences>, db: State<Mutex<Connection>>) -> Outcome<Preferences> {
    preferences(&db.lock().unwrap(), change)
}
#[tauri::command]
fn smoke_mode() -> bool {
    std::env::args_os()
        .nth(1)
        .is_some_and(|arg| arg == "--smoke-test")
}
#[tauri::command]
fn restart_phase() -> Option<String> {
    if !smoke_mode() {
        return None;
    }
    std::env::args()
        .nth(2)
        .filter(|s| matches!(s.as_str(), "restart-write" | "restart-read" | "sustained"))
}
#[tauri::command]
fn ssh_fixture() -> Option<(u16, String)> {
    if !smoke_mode() {
        return None;
    }
    let port = std::env::args().nth(2)?.parse().ok()?;
    let path = std::env::current_dir().ok()?.join("fixture_ed25519");
    Some((port, path.to_str()?.to_owned()))
}
#[tauri::command]
fn smoke_complete(app: tauri::AppHandle, passed: bool, stage: u8) {
    if smoke_mode() {
        app.exit(if passed { 0 } else { stage.max(1).into() })
    }
}
#[tauri::command]
fn workload_progress(
    window: tauri::Window,
    seconds: u32,
    batches: u32,
    bytes: u32,
    frames: u32,
    p95: u32,
    finished: bool,
) {
    if restart_phase().as_deref() == Some("sustained") {
        let state = if finished { "done" } else { "running" };
        let _ = window.set_title(&format!(
            "DendriHop {state} {seconds} {batches} {bytes} {frames} {p95}"
        ));
    }
}
#[tauri::command]
fn next_display(window: tauri::Window) -> Result<(), String> {
    let monitors = window.available_monitors().map_err(|e| e.to_string())?;
    if monitors.len() < 2 {
        return Err("Only one display is available.".into());
    }
    if window.is_maximized().map_err(|e| e.to_string())?
        || window.is_fullscreen().map_err(|e| e.to_string())?
    {
        return Err("Restore the window before moving to another display.".into());
    }
    let current = window.current_monitor().map_err(|e| e.to_string())?;
    let index = current
        .and_then(|m| {
            monitors
                .iter()
                .position(|item| item.position() == m.position())
        })
        .map_or(0, |i| (i + 1) % monitors.len());
    let area = monitors[index].work_area();
    let size = window.outer_size().map_err(|e| e.to_string())?;
    let offset = |space: u32, used: u32| (space.saturating_sub(used) / 2) as i32;
    window
        .set_position(tauri::PhysicalPosition::new(
            area.position.x + offset(area.size.width, size.width),
            area.position.y + offset(area.size.height, size.height),
        ))
        .map_err(|e| e.to_string())
}
#[tauri::command]
fn ui_ready(window: tauri::Window) {
    if std::env::args().nth(1).as_deref() == Some("--benchmark") {
        let _ = window.set_title("DendriHop benchmark ready");
    }
}
// This is an advisory WebView2 setting. Older runtimes retain their defaults.
#[tauri::command]
fn memory_mode(window: tauri::WebviewWindow, idle: bool) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows_core::Interface;
    let _ = window.with_webview(move |webview| {
        // Access the COM controller only on the owning WebView thread.
        unsafe {
            if let Ok(core) = webview.controller().CoreWebView2() {
                if let Ok(view) = core.cast::<ICoreWebView2_19>() {
                    let level = if idle {
                        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                    } else {
                        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                    };
                    let _ = view.SetMemoryUsageTargetLevel(level);
                }
            }
        }
    });
}
fn main() {
    // Limit idle GPU memory. Preserve any explicit WebView2 configuration.
    let software = std::env::var_os("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").is_none()
        && !std::env::args_os().any(|a| a == "--hardware-rendering");
    tauri::Builder::default()
        .plugin(
            tauri::plugin::Builder::<tauri::Wry>::new("local-navigation")
                .on_navigation(|window, url| {
                    window.label() == "main"
                        && url.host_str() == Some("tauri.localhost")
                        && matches!(url.scheme(), "http" | "https")
                        && url.port().is_none()
                        && url.username().is_empty()
                        && url.password().is_none()
                        && url.query().is_none()
                        && matches!(url.path(), "/" | "/index.html")
                })
                .build(),
        )
        .manage(Mutex::new(Tabs::default()))
        .manage(ssh::Pending::default())
        .manage(ssh::auth::Questions::default())
        .setup(move |app| {
            let path = app.path().app_local_data_dir()?;
            std::fs::create_dir_all(&path)?;
            let mut db = if smoke_mode() {
                Connection::open_in_memory()?
            } else {
                Connection::open(path.join("preferences.db"))?
            };
            let vault = path.join("vault.db");
            profiles::init(
                &mut db,
                if smoke_mode() {
                    ":memory:"
                } else {
                    vault.to_str().ok_or("Invalid vault path")?
                },
            )?;
            app.manage(Mutex::new(db));
            // WebView2 requires the same flags in every window sharing a profile.
            // If another build owns the profile, try its renderer without changing storage.
            let external = std::env::var_os("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").is_some();
            let open = |low: bool| -> tauri::Result<_> {
                let window = tauri::WebviewWindowBuilder::from_config(
                    app.handle(),
                    &app.config().app.windows[0],
                )?;
                if low {
                    window.additional_browser_args("--disable-gpu").build()
                } else {
                    window.build()
                }
            };
            let retry = std::env::var_os("DENDRIHOP_RENDERER_RETRY");
            let low = retry.as_ref().map_or(software, |v| v == "software");
            if retry.is_some() {
                std::env::remove_var("DENDRIHOP_RENDERER_RETRY");
            }
            if let Err(error) = open(low) {
                // WebView2 caches a failed environment within this process. Retry once
                // in a fresh process only for ERROR_INVALID_STATE (shared profile flags).
                if external || retry.is_some() || !error.to_string().contains("0x8007139F") {
                    return Err(error.into());
                }
                let mut next = std::process::Command::new(std::env::current_exe()?);
                next.args(std::env::args_os().skip(1)).env(
                    "DENDRIHOP_RENDERER_RETRY",
                    if low { "hardware" } else { "software" },
                );
                let mut child = next.spawn()?;
                if smoke_mode() {
                    std::process::exit(child.wait()?.code().unwrap_or(1))
                }
                std::process::exit(0);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            configs::configs,
            journal::journal,
            assistant::ask,
            assistant::cancel_assistant,
            next_display,
            ui_ready,
            workload_progress,
            memory_mode,
            ssh::workflow::workflow_step,
            ssh::workflow::cancel_workflow,
            launch,
            console::open_console,
            console::ports,
            console::serial_control,
            gns3::gns3,
            gns3::console_command,
            gns3::project_nodes,
            restart_phase,
            ssh::files::directory,
            ssh::files::transfer,
            ssh::files::transfer_status,
            ssh::fixture::exercise_tools,
            ssh::tunnels::tunnels,
            input,
            output,
            terminal_frame,
            resize,
            finish,
            profiles::profiles,
            profiles::save_profile,
            profiles::delete_profile,
            profiles::host_keys,
            profiles::forget_host,
            putty::putty_sessions,
            ssh::auth::challenge,
            ssh::auth::respond,
            ssh::algorithms,
            ssh::connect_ssh,
            ssh::cancel_ssh,
            appearance,
            smoke_mode,
            ssh_fixture,
            ssh::monitor::sample,
            ops::operate,
            ops::save_report,
            ops::cancel_operation,
            ops::tool_terminal,
            smoke_complete
        ])
        .run(tauri::generate_context!())
        .expect("DendriHop failed to start");
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stale_session() {
        assert!(Tabs::default().get(42).is_err())
    }
    #[test]
    fn persistence() {
        let path = std::env::temp_dir().join(format!("dendrihop-test-{}.db", std::process::id()));
        {
            let db = Connection::open(&path).unwrap();
            let mut p = preferences(&db, None).unwrap();
            p.size = 19;
            preferences(&db, Some(p)).unwrap();
        }
        let db = Connection::open(&path).unwrap();
        let mut p = preferences(&db, None).unwrap();
        assert_eq!(p.size, 19);
        p.font = "malformed".into();
        assert!(preferences(&db, Some(p)).is_err());
        drop(db);
        std::fs::remove_file(path).unwrap()
    }
}
