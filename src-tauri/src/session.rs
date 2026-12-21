use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use std::{
    io::{Read, Write},
    sync::mpsc::{sync_channel, Receiver, SyncSender, TryRecvError},
    thread,
};
use windows_sys::Win32::{
    Foundation::CloseHandle,
    System::{JobObjects::*, SystemInformation::GetSystemDirectoryW, Threading::*},
};

pub type Outcome<T> = Result<T, String>;
pub fn dimensions(cols: u16, rows: u16) -> Outcome<PtySize> {
    if !(2..=500).contains(&cols) || !(1..=250).contains(&rows) {
        return Err("Invalid terminal size".into());
    }
    Ok(PtySize {
        rows,
        cols,
        pixel_width: 0,
        pixel_height: 0,
    })
}

pub(crate) fn system_directory() -> Outcome<std::path::PathBuf> {
    let mut buffer = [0u16; 512];
    let len = unsafe { GetSystemDirectoryW(buffer.as_mut_ptr(), buffer.len() as u32) } as usize;
    if len == 0 || len >= buffer.len() {
        return Err("System directory unavailable".into());
    }
    let system = std::path::PathBuf::from(String::from_utf16_lossy(&buffer[..len]));
    Ok(system)
}
fn shell_command(shell: &str) -> Outcome<CommandBuilder> {
    let system = system_directory()?;
    let (binary, flag) = match shell {
        "cmd" => ("cmd.exe", "/D"),
        "powershell" => (r"WindowsPowerShell\v1.0\powershell.exe", "-NoProfile"),
        _ => return Err("Unknown shell".into()),
    };
    let mut command = CommandBuilder::new(system.join(binary));
    command.arg(flag);
    if let Some(home) = std::env::var_os("USERPROFILE") {
        command.cwd(home)
    }
    Ok(command)
}

// One Windows job per tab. Closing the last handle terminates descendants.
pub(crate) struct Job(isize);
impl Drop for Job {
    fn drop(&mut self) {
        unsafe {
            CloseHandle(self.0 as _);
        }
    }
}
pub(crate) fn attach(pid: u32) -> Outcome<Job> {
    unsafe {
        let raw = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if raw.is_null() {
            return Err("Cannot create session job".into());
        }
        let job = Job(raw as isize);
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        if SetInformationJobObject(
            raw,
            JobObjectExtendedLimitInformation,
            &info as *const _ as _,
            std::mem::size_of_val(&info) as u32,
        ) == 0
        {
            return Err("Cannot configure job".into());
        }
        let process = OpenProcess(PROCESS_SET_QUOTA | PROCESS_TERMINATE, 0, pid);
        if process.is_null() {
            return Err("Cannot open shell process".into());
        }
        let assigned = AssignProcessToJobObject(raw, process);
        CloseHandle(process);
        if assigned == 0 {
            return Err("Cannot isolate session lifetime".into());
        }
        Ok(job)
    }
}

pub struct Session {
    _job: Job,
    child: Box<dyn Child + Send + Sync>,
    output: Receiver<Vec<u8>>,
    input: SyncSender<String>,
    pub master: Box<dyn MasterPty + Send>,
}
impl Drop for Session {
    fn drop(&mut self) {
        let _ = self.child.kill();
    }
}
impl Session {
    pub fn open(shell: &str, size: PtySize) -> Outcome<Self> {
        Self::command(shell_command(shell)?, size)
    }
    pub fn command(command: CommandBuilder, size: PtySize) -> Outcome<Self> {
        let pair = native_pty_system()
            .openpty(size)
            .map_err(|e| e.to_string())?;
        let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
        let mut writer = pair.master.take_writer().map_err(|e| e.to_string())?;
        let mut child = pair
            .slave
            .spawn_command(command)
            .map_err(|e| e.to_string())?;
        drop(pair.slave);
        let job = match child
            .process_id()
            .ok_or("Missing process ID".to_string())
            .and_then(attach)
        {
            Ok(job) => job,
            Err(error) => {
                let _ = child.kill();
                return Err(error);
            }
        };
        let (send, output) = sync_channel(32);
        let (input, receive) = sync_channel::<String>(32);
        thread::spawn(move || {
            let mut buf = [0; 8192];
            while let Ok(count) = reader.read(&mut buf) {
                if count == 0 {
                    break;
                }
                // Leave room for the IPC marker so a single chunk needs no reallocation.
                let mut packet = Vec::with_capacity(count + 1);
                packet.extend_from_slice(&buf[..count]);
                if send.send(packet).is_err() {
                    break;
                }
            }
        });
        thread::spawn(move || {
            for data in receive {
                if writer.write_all(data.as_bytes()).is_err() {
                    break;
                }
            }
        });
        Ok(Self {
            _job: job,
            child,
            master: pair.master,
            output,
            input,
        })
    }
    pub fn write(&self, data: String) -> Outcome<()> {
        if data.len() > 65536 {
            return Err("Input exceeds 64 KiB".into());
        }
        self.input
            .try_send(data)
            .map_err(|_| "Shell input unavailable or busy".into())
    }
    pub fn read(&self) -> Option<Vec<u8>> {
        collect_frame(|| match self.output.try_recv() {
            Ok(chunk) => Ok(chunk),
            Err(TryRecvError::Empty) => Err(false),
            Err(TryRecvError::Disconnected) => Err(true),
        })
    }
}

// Merge only already-queued bytes. Never wait while holding the session registry.
// Stop between packets so the final packet stays intact. Defer EOF until drained.
fn collect_frame(mut next: impl FnMut() -> Result<Vec<u8>, bool>) -> Option<Vec<u8>> {
    let mut frame = match next() {
        Ok(v) => v,
        Err(closed) => return (!closed).then(Vec::new),
    };
    for _ in 1..32 {
        if frame.len() >= 32 * 1024 {
            break;
        }
        let Ok(chunk) = next() else { break };
        frame.reserve(chunk.len() + 1);
        frame.extend_from_slice(&chunk);
    }
    Some(frame)
}

pub fn network_frame(rx: &mut tokio::sync::mpsc::Receiver<Vec<u8>>) -> Option<Vec<u8>> {
    collect_frame(|| {
        rx.try_recv()
            .map_err(|e| matches!(e, tokio::sync::mpsc::error::TryRecvError::Disconnected))
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn frame_order_and_eof() {
        let (tx, mut rx) = tokio::sync::mpsc::channel(64);
        assert_eq!(network_frame(&mut rx), Some(vec![]));
        for n in 0..40 {
            tx.try_send(vec![n; 2048]).unwrap()
        }
        drop(tx);
        let mut all = Vec::new();
        while let Some(v) = network_frame(&mut rx) {
            assert!(!v.is_empty() && v.len() <= 32768);
            all.extend(v);
        }
        assert_eq!(all, (0..40).flat_map(|i| vec![i; 2048]).collect::<Vec<_>>());
    }
    #[test]
    #[ignore = "release performance experiment, run explicitly"]
    fn measure_pty() {
        use std::time::{Duration, Instant};
        fn until(s: &Session, pattern: &[u8]) -> usize {
            let start = Instant::now();
            let mut out = Vec::new();
            let mut sent = false;
            loop {
                assert!(start.elapsed() < Duration::from_secs(30));
                let b = s.read().unwrap();
                if b.is_empty() {
                    thread::sleep(Duration::from_millis(1));
                    continue;
                }
                let offset = out.len().saturating_sub(pattern.len());
                out.extend(b);
                if !sent
                    && out
                        .iter()
                        .take(200)
                        .copied()
                        .collect::<Vec<_>>()
                        .windows(4)
                        .any(|p| p == b"\x1b[6n")
                {
                    s.write("\x1b[1;1R".into()).unwrap();
                    sent = true
                }
                if out[offset..].windows(pattern.len()).any(|p| p == pattern) {
                    return out.len();
                }
                assert!(out.len() < 8 * 1024 * 1024)
            }
        }
        let mut sessions = Vec::new();
        for _ in 0..4 {
            let s = Session::open("cmd", dimensions(100, 30).unwrap()).unwrap();
            until(&s, b">");
            sessions.push(s);
        }
        let mut latency = vec![];
        for i in 0..40 {
            let s = &sessions[i % 4];
            let now = Instant::now();
            s.write("set /a 731*313\r".into()).unwrap();
            until(s, b"228803");
            latency.push(now.elapsed().as_micros())
        }
        latency.sort();
        let now = Instant::now();
        for i in 0..100 {
            sessions[i % 4]
                .master
                .resize(dimensions(88 + (i % 17) as u16, 30).unwrap())
                .unwrap()
        }
        let resize = now.elapsed().as_millis();
        let now = Instant::now();
        let s = &sessions[0];
        s.write("@for /l %a in (1,1,16000) do @echo abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789\rset /a 845*237\r".into()).unwrap();
        let bytes = until(s, b"200265");
        assert!(bytes > 900000);
        println!("40 command roundtrips median {} us p95 {} us, 100 resize calls {} ms, {} bytes in {} ms",latency[20],latency[37],resize,bytes,now.elapsed().as_millis())
    }
    #[test]
    fn rejects_untrusted_parameters() {
        assert!(shell_command("calc.exe").is_err());
        assert!(dimensions(0, 20).is_err());
        assert!(dimensions(500, 251).is_err());
    }
    #[test]
    fn real_shells() {
        for shell in ["cmd", "powershell"] {
            let s = Session::open(shell, dimensions(80, 24).unwrap()).unwrap();
            s.master.resize(dimensions(100, 30).unwrap()).unwrap();
            assert!(s.write("x".repeat(65537)).is_err());
            let command = if shell == "cmd" {
                "set /a 731*313\r"
            } else {
                "731*313\r"
            };
            let mut out = Vec::new();
            let mut sent = false;
            let mut cursor_reported = false;
            for _ in 0..600 {
                out.extend(s.read().unwrap());
                // ConPTY waits for the cursor position. xterm.js replies in the app.
                if !cursor_reported && out.windows(4).any(|bytes| bytes == b"\x1b[6n") {
                    s.write("\x1b[1;1R".into()).unwrap();
                    cursor_reported = true;
                }
                if !sent && out.contains(&b'>') {
                    s.write(command.into()).unwrap();
                    sent = true;
                }
                if String::from_utf8_lossy(&out).contains("228803") {
                    break;
                }
                thread::sleep(std::time::Duration::from_millis(25))
            }
            assert!(
                String::from_utf8_lossy(&out).contains("228803"),
                "{shell} failed. Output length {}, prompt seen {sent}, cursor query {}",
                out.len(),
                out.windows(4).any(|bytes| bytes == b"\x1b[6n")
            );
            let pid = s.child.process_id().unwrap();
            unsafe {
                let handle = OpenProcess(PROCESS_SYNCHRONIZE, 0, pid);
                assert!(!handle.is_null());
                drop(s);
                let status = WaitForSingleObject(handle, 5000);
                CloseHandle(handle);
                assert_eq!(status, 0, "shell did not exit after session close");
            }
        }
    }
}
