use super::*;
use russh_sftp::{client::SftpSession, protocol::OpenFlags};
use sha2::{Digest, Sha256};
use std::io::Error;
use tokio::io::AsyncSeekExt;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use std::sync::{
    atomic::{AtomicU64, Ordering},
    LazyLock,
};
use tokio::sync::watch;
#[derive(Default)]
pub(super) struct Progress {
    pub(super) done: AtomicU64,
    total: AtomicU64,
    hash: Mutex<Sha256>,
    verifying: std::sync::atomic::AtomicBool,
}
impl Progress {
    fn digest(&self) -> String {
        self.hash
            .lock()
            .unwrap()
            .clone()
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect()
    }
    fn compare(&self, other: &Progress) -> Outcome<()> {
        if self.digest() != other.digest() {
            return Err("SHA-256 mismatch. Transfer could not be verified.".into());
        }
        Ok(())
    }
}
async fn verify(
    reader: &mut (impl tokio::io::AsyncRead + Unpin),
    progress: &Progress,
) -> Outcome<()> {
    progress.verifying.store(true, Ordering::Relaxed);
    let check = Progress::default();
    pump(
        reader,
        &mut tokio::io::sink(),
        Some(progress.done.load(Ordering::Relaxed)),
        &check,
    )
    .await
    .map_err(|e| format!("Read-back failed. {e}"))?;
    progress.compare(&check)
}
async fn verify_local(file: &mut tokio::fs::File, progress: &Progress) -> Outcome<()> {
    file.rewind().await.map_err(|e| e.to_string())?;
    verify(file, progress).await
}
async fn verify_remote(fs: &SftpSession, path: &str, progress: &Progress) -> Outcome<()> {
    let mut reader = fs
        .open(path)
        .await
        .map_err(|e| format!("Cannot verify upload. Read permission required. {e}"))?;
    verify(&mut reader, progress).await
}
pub(super) mod resume;
type Jobs = std::collections::HashMap<u32, (Arc<Progress>, watch::Sender<bool>)>;
static JOBS: LazyLock<Mutex<Jobs>> = LazyLock::new(Default::default);
struct Job(u32);
impl Drop for Job {
    fn drop(&mut self) {
        JOBS.lock().unwrap().remove(&self.0);
    }
}
#[tauri::command]
pub fn transfer_status(id: u32, cancel: bool) -> Option<(u64, u64, bool)> {
    let jobs = JOBS.lock().unwrap();
    let (progress, stop) = jobs.get(&id)?;
    if cancel {
        let _ = stop.send(true);
    }
    Some((
        progress.done.load(Ordering::Relaxed),
        progress.total.load(Ordering::Relaxed),
        progress.verifying.load(Ordering::Relaxed),
    ))
}
async fn pump(
    reader: &mut (impl tokio::io::AsyncRead + Unpin),
    writer: &mut (impl tokio::io::AsyncWrite + Unpin),
    size: Option<u64>,
    progress: &Progress,
) -> std::io::Result<u64> {
    progress
        .total
        .store(size.unwrap_or_default(), Ordering::Relaxed);
    let mut buf = vec![0u8; 32768];
    let mut count = progress.done.load(Ordering::Relaxed);
    loop {
        let n = reader.read(&mut buf).await?;
        if n == 0 {
            break;
        }
        if size.is_some_and(|s| count + n as u64 > s) {
            return Err(Error::other("File size changed"));
        }
        writer.write_all(&buf[..n]).await?;
        progress.hash.lock().unwrap().update(&buf[..n]);
        count += n as u64;
        progress.done.store(count, Ordering::Relaxed);
    }
    writer.flush().await?;
    if size.is_some_and(|s| s != count) {
        return Err(Error::other("Incomplete transfer"));
    }
    Ok(count)
}
fn unsafe_text(path: &str) -> bool {
    path.chars()
        .any(|c| c.is_control() || matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))
}
fn valid(name: &str) -> bool {
    !matches!(name, "" | "." | "..")
        && !unsafe_text(name)
        && !name
            .chars()
            .any(|c| c.is_control() || matches!(c, '/' | '\\' | ':'))
}
async fn channel(handle: &Handle) -> Outcome<Channel<client::Msg>> {
    handle
        .channel_open_session()
        .await
        .map_err(|_| "Server refused file channel.".into())
}
async fn sftp(handle: &Handle) -> Outcome<SftpSession> {
    let mut ch = channel(handle).await?;
    ch.request_subsystem(true, "sftp")
        .await
        .map_err(|_| "SFTP unavailable.")?;
    accepted(&mut ch, "Server refused SFTP.").await?;
    SftpSession::new(ch.into_stream())
        .await
        .map_err(|e| e.to_string())
}
#[derive(Serialize)]
pub struct Listing {
    path: String,
    entries: Vec<(String, bool, u64)>,
}
#[tauri::command]
pub async fn directory(
    tabs: Registry<'_>,
    id: u32,
    path: String,
    action: String,
    name: String,
    new_name: String,
) -> Outcome<Listing> {
    let handle = tools(&tabs, id)?.handle;
    let fs = timeout(Duration::from_secs(15), sftp(&handle))
        .await
        .map_err(|_| "SFTP unavailable or timed out.")??;
    let path = fs.canonicalize(path).await.map_err(|e| e.to_string())?;
    if unsafe_text(&path) || !path.starts_with('/') {
        return Err("Invalid remote directory".into());
    }
    let child = |s: &str| format!("{}/{}", path.trim_end_matches('/'), s);
    if action != "list" {
        if !valid(&name) {
            return Err("Invalid remote name".into());
        }
        match action.as_str() {
            "mkdir" => fs.create_dir(child(&name)).await,
            "rename" if valid(&new_name) => fs.rename(child(&name), child(&new_name)).await,
            "delete" => fs.remove_file(child(&name)).await,
            "rmdir" => fs.remove_dir(child(&name)).await,
            _ => return Err("Invalid operation or name".into()),
        }
        .map_err(|e| e.to_string())?;
    }
    let entries = fs
        .read_dir(&path)
        .await
        .map_err(|e| e.to_string())?
        .filter(|e| valid(&e.file_name()))
        .map(|e| (e.file_name(), e.file_type().is_dir(), e.metadata().len()))
        .take(10001)
        .collect::<Vec<_>>();
    if entries.len() > 10000 {
        return Err(
            "Directory exceeds the 10,000 entry display limit. Open a smaller directory.".into(),
        );
    }
    Ok(Listing { path, entries })
}
async fn ack(stream: &mut (impl tokio::io::AsyncRead + Unpin)) -> std::io::Result<()> {
    if stream.read_u8().await? != 0 {
        return Err(Error::other("SCP peer rejected transfer"));
    }
    Ok(())
}
async fn scp(
    handle: &Handle,
    path: &str,
    file: &mut tokio::fs::File,
    upload: bool,
    discard: bool,
    progress: &Progress,
) -> Outcome<u64> {
    let name = path.rsplit('/').next().unwrap_or("");
    if !valid(name)
        || !path.starts_with('/')
        || !path
            .chars()
            .all(|c| c.is_alphanumeric() || "/._- ".contains(c))
    {
        return Err("SCP requires an absolute path with letters, digits, spaces, dots, underscores or hyphens.".into());
    }
    let mut ch = channel(handle).await?;
    let mode = if upload { "-t" } else { "-f" };
    let command = format!("scp {mode} '{}'", path.replace('\'', "'\\''"));
    ch.exec(true, command)
        .await
        .map_err(|_| "SCP exec failed.")?;
    accepted(&mut ch, "Server refused SCP.").await?;
    let mut stream = ch.into_stream();
    let transfer = async {
        if upload {
            let size = file.metadata().await?.len();
            ack(&mut stream).await?;
            stream
                .write_all(format!("C0600 {size} {name}\n").as_bytes())
                .await?;
            ack(&mut stream).await?;
            let sent = pump(&mut file.take(size), &mut stream, Some(size), progress).await?;
            if sent != size {
                return Err(Error::other("Local file changed"));
            }
            stream.write_u8(0).await?;
            ack(&mut stream).await?;
            Ok(sent)
        } else {
            stream.write_u8(0).await?;
            let mut line = Vec::new();
            loop {
                let b = stream.read_u8().await?;
                if b == 10 {
                    break;
                }
                if b < 32 || line.len() > 4096 {
                    return Err(Error::other("SCP rejected or invalid header"));
                }
                line.push(b)
            }
            let header = std::str::from_utf8(&line).map_err(Error::other)?;
            let mut fields = header.splitn(3, ' ');
            if !fields
                .next()
                .is_some_and(|s| s.starts_with('C') && s.len() == 5)
            {
                return Err(Error::other("Expected one regular file"));
            }
            let size = fields
                .next()
                .and_then(|s| s.parse::<u64>().ok())
                .ok_or(Error::other("Invalid SCP size"))?;
            if fields.next() != Some(name) {
                return Err(Error::other("SCP name mismatch"));
            }
            stream.write_u8(0).await?;
            let mut body = (&mut stream).take(size);
            let count = if discard {
                pump(&mut body, &mut tokio::io::sink(), Some(size), progress).await?
            } else {
                pump(&mut body, file, Some(size), progress).await?
            };
            if count != size {
                return Err(Error::other("Truncated transfer"));
            }
            ack(&mut stream).await?;
            stream.write_u8(0).await?;
            Ok(count)
        }
    };
    timeout(Duration::from_secs(3600), transfer)
        .await
        .map_err(|_| "SCP exceeded one hour. Check for a partial upload.")?
        .map_err(|e| e.to_string())
}
pub(super) async fn copy(
    handle: &Handle,
    path: &str,
    file: &mut tokio::fs::File,
    upload: bool,
    legacy: bool,
    progress: &Progress,
) -> Outcome<u64> {
    if legacy {
        let count = scp(handle, path, file, upload, false, progress).await?;
        verify_local(file, progress).await?;
        if upload {
            let check = Progress::default();
            scp(handle, path, file, false, true, &check)
                .await
                .map_err(|e| format!("SCP upload could not be read back. {e}"))?;
            progress.compare(&check)?;
        }
        return Ok(count);
    }
    let fs = sftp(handle).await?;
    if upload {
        let mut dest = fs
            .open_with_flags(
                path,
                OpenFlags::WRITE | OpenFlags::CREATE | OpenFlags::EXCLUDE,
            )
            .await
            .map_err(|e| e.to_string())?;
        let size = file.metadata().await.map_err(|e| e.to_string())?.len();
        let result = pump(file, &mut dest, Some(size), progress).await;
        let close = dest.close().await;
        if result.is_err() || close.is_err() {
            return Err("Upload interrupted. Check the destination for a partial file.".into());
        }
        verify_local(file, progress).await?;
        verify_remote(&fs, path, progress).await?;
        Ok(size)
    } else {
        let mut src = fs.open(path).await.map_err(|e| e.to_string())?;
        let size = fs.metadata(path).await.ok().and_then(|m| m.size);
        let n = pump(&mut src, file, size, progress)
            .await
            .map_err(|e| e.to_string())?;
        verify_local(file, progress).await?;
        Ok(n)
    }
}
pub(super) async fn tracked(
    id: u32,
    handle: &Handle,
    path: &str,
    file: &mut tokio::fs::File,
    upload: bool,
    legacy: bool,
) -> Outcome<(u64, String)> {
    run_job(
        id,
        if upload {
            "Cancelled. A partial remote file may remain."
        } else {
            "Download cancelled."
        },
        |progress| async move { copy(handle, path, file, upload, legacy, &progress).await },
    )
    .await
}
async fn run_job<F: std::future::Future<Output = Outcome<u64>>>(
    id: u32,
    message: &str,
    work: impl FnOnce(Arc<Progress>) -> F,
) -> Outcome<(u64, String)> {
    let progress = Arc::new(Progress::default());
    let (tx, mut stop) = watch::channel(false);
    let _guard = {
        let mut jobs = JOBS.lock().unwrap();
        if jobs.contains_key(&id) {
            return Err("Transfer already running".into());
        }
        jobs.insert(id, (progress.clone(), tx));
        Job(id)
    };
    tokio::select! {
    biased;
    _=stop.changed()=>Err(message.into()),
    result=work(progress.clone())=>result.map(|n|(n,progress.digest())),
    }
}
#[tauri::command]
pub async fn transfer(
    tabs: Registry<'_>,
    id: u32,
    path: String,
    upload: bool,
    legacy: bool,
    resumable: bool,
) -> Outcome<Option<(u64, String)>> {
    if resumable && legacy {
        return Err("Resume requires SFTP.".into());
    }
    let Tools {
        handle, identity, ..
    } = tools(&tabs, id)?;
    let name = path.rsplit('/').next().unwrap_or("");
    if !valid(name) || unsafe_text(&path) {
        return Err("Choose a remote filename.".into());
    }
    let dialog = rfd::AsyncFileDialog::new();
    if upload {
        let Some(local) = dialog.pick_file().await else {
            return Ok(None);
        };
        if resumable {
            return resume::transfer(id, &handle, &identity, &path, local.path(), true)
                .await
                .map(Some);
        }
        let mut file = tokio::fs::File::open(local.path())
            .await
            .map_err(|e| e.to_string())?;
        tracked(id, &handle, &path, &mut file, true, legacy)
            .await
            .map(Some)
    } else {
        let stem = name.split('.').next().unwrap_or("").trim().to_uppercase();
        let unsafe_name = name.ends_with([' ', '.'])
            || name.contains(['*', '?', '<', '>', '"', '|'])
            || matches!(
                stem.as_str(),
                "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
            )
            || ["COM", "LPT"].iter().any(|prefix| {
                stem.strip_prefix(prefix)
                    .is_some_and(|s| s.chars().count() == 1 && s.chars().all(char::is_numeric))
            });
        let Some(local) = dialog
            .set_file_name(if unsafe_name { "download.bin" } else { name })
            .save_file()
            .await
        else {
            return Ok(None);
        };
        if resumable {
            return resume::transfer(id, &handle, &identity, &path, local.path(), false)
                .await
                .map(Some);
        }
        let temp =
            tempfile::NamedTempFile::new_in(local.path().parent().ok_or("Invalid location")?)
                .map_err(|e| e.to_string())?;
        let mut file = tokio::fs::File::from_std(temp.reopen().map_err(|e| e.to_string())?);
        let count = tracked(id, &handle, &path, &mut file, false, legacy).await?;
        file.sync_all().await.map_err(|e| e.to_string())?;
        drop(file);
        temp.persist_noclobber(local.path())
            .map_err(|_| "Choose a new local filename.")?;
        Ok(Some(count))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reject_ambiguous_names() {
        for name in ["..", "a/b", "a:b", "a\\b", "x\u{202e}txt.exe", "a\nb"] {
            assert!(!valid(name))
        }
        assert!(valid("résumé 1.txt"))
    }
    #[tokio::test]
    async fn full_digest_readback() {
        let progress = Progress::default();
        let mut out = Vec::new();
        pump(&mut b"abc".as_slice(), &mut out, Some(3), &progress)
            .await
            .unwrap();
        assert_eq!(
            progress.digest(),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert!(verify(&mut b"abc".as_slice(), &progress).await.is_ok());
        assert!(verify(&mut b"axc".as_slice(), &progress).await.is_err());
    }
    #[tokio::test]
    async fn detects_short_or_oversized_download() {
        for expected in [2, 6] {
            let progress = Progress::default();
            let mut data = Vec::new();
            assert!(
                pump(&mut b"abc".as_slice(), &mut data, Some(expected), &progress)
                    .await
                    .is_err()
            );
        }
    }
}
