use super::*;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};

type Flag = Arc<AtomicBool>;
static ACTIVE: Mutex<Vec<(u32, Flag)>> = Mutex::new(Vec::new());
struct Lease(u32);
impl Drop for Lease {
    fn drop(&mut self) {
        ACTIVE.lock().unwrap().retain(|(n, _)| *n != self.0)
    }
}
fn register(id: u32) -> Outcome<(Lease, Flag)> {
    let mut jobs = ACTIVE.lock().unwrap();
    if jobs.len() >= 2 || jobs.iter().any(|(n, _)| *n == id) {
        return Err("Workflow target busy or concurrency limit reached".into());
    }
    let stop = Flag::default();
    jobs.push((id, stop.clone()));
    Ok((Lease(id), stop))
}
#[tauri::command]
pub fn cancel_workflow() {
    for (_, stop) in ACTIVE.lock().unwrap().iter() {
        stop.store(true, Ordering::SeqCst)
    }
}
fn plan(action: &str, value: &str) -> Outcome<(String, &'static str)> {
    let (remote,local)=match action{
 "Hostname"=>("hostname".into(),"[Environment]::MachineName"),
 "Clock"=>("date -u".into(),"[DateTime]::UtcNow.ToString('u')"),
 "Disk"=>("df -P /".into(),"Get-PSDrive -PSProvider FileSystem | Select-Object Name,Used,Free | Format-Table"),
 "Uptime"=>("uptime".into(),"(Get-Date)-(Get-CimInstance Win32_OperatingSystem).LastBootUpTime"),
 "Service" if value.len()<=64 && value.starts_with(|c:char|c.is_ascii_alphanumeric()) && value.bytes().all(|b|b.is_ascii_alphanumeric()||b"._-".contains(&b))=>
 (format!("systemctl is-active -- {value}"),"$s=Get-Service -Name $env:DH_SERVICE -ErrorAction Stop; $s.Status.ToString(); if($s.Status -ne 'Running'){exit 3}"),
 _=>return Err("Unsupported action or invalid service name".into())
 };
    if action != "Service" && !value.is_empty() {
        return Err("Unexpected parameter".into());
    }
    Ok((remote, local))
}
async fn remote(handle: Handle, command: String) -> Outcome<String> {
    let mut ch = handle
        .channel_open_session()
        .await
        .map_err(|e| e.to_string())?;
    ch.exec(true, command).await.map_err(|e| e.to_string())?;
    let mut data = Vec::new();
    let mut code = None;
    while let Some(msg) = ch.wait().await {
        match msg {
            ChannelMsg::Data { data: b } | ChannelMsg::ExtendedData { data: b, .. } => {
                if data.len() + b.len() > 16384 {
                    return Err("Output exceeded 16 KiB".into());
                }
                data.extend_from_slice(&b)
            }
            ChannelMsg::Failure => return Err("SSH execution denied".into()),
            ChannelMsg::ExitStatus { exit_status } => code = Some(exit_status),
            ChannelMsg::Close => break,
            _ => {}
        }
    }
    let out = String::from_utf8_lossy(&data).into_owned();
    match code {
        Some(0) => Ok(out),
        Some(n) => Err(format!("Exit {n} · {out}")),
        None => Err("Missing SSH exit status".into()),
    }
}
#[tauri::command]
pub async fn workflow_step(
    tabs: Registry<'_>,
    id: u32,
    action: String,
    value: String,
    seconds: u64,
) -> Outcome<String> {
    if !(2..=30).contains(&seconds) {
        return Err("Use a timeout from 2 to 30 seconds".into());
    }
    let (cmd, script) = plan(&action, &value)?;
    let (_lease, stop) = register(id)?;
    if id == 0 {
        return tauri::async_runtime::spawn_blocking(move || {
            let mut c = Command::new(
                crate::session::system_directory()?.join(r"WindowsPowerShell\v1.0\powershell.exe"),
            );
            c.env("DH_SERVICE", value).args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                &format!("$ErrorActionPreference='Stop'; {script}"),
            ]);
            crate::ops::run_with_limit(&mut c, stop, seconds)
        })
        .await
        .map_err(|e| e.to_string())?;
    }
    let handle = tools(&tabs, id)?.handle;
    tokio::select! {
    result=timeout(Duration::from_secs(seconds),remote(handle,cmd))=>result.map_err(|_|"Workflow timed out")?,
    _=async{while !stop.load(Ordering::SeqCst){tokio::time::sleep(Duration::from_millis(50)).await}}=>Err("Cancelled".into())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn allowlist() {
        for v in [
            "", "-x", "a;b", "foo\nbar", "a b", "a*", "../svc", "$HOME", "svc'",
        ] {
            assert!(plan("Service", v).is_err())
        }
        assert!(plan("Disk", "extra").is_err());
        assert!(plan("Shell", "").is_err());
        assert_eq!(
            plan("Service", "ssh.service").unwrap().0,
            "systemctl is-active -- ssh.service"
        );
    }
    #[test]
    fn bounded_jobs() {
        let (first, stop) = register(77).unwrap();
        let _second = register(78).unwrap();
        assert!(register(77).is_err());
        assert!(register(79).is_err());
        cancel_workflow();
        assert!(stop.load(Ordering::SeqCst));
        drop(first);
        assert!(register(79).is_ok())
    }
}
