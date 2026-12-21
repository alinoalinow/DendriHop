use super::*;
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};
use tokio::net::TcpListener;

// Used only during isolated executable tests with disposable fixture data.
#[tauri::command]
pub async fn exercise_tools(id: u32, tabs: Registry<'_>) -> Outcome<()> {
    if !crate::smoke_mode() {
        return Err("Test mode required".into());
    }
    let h = tools(&tabs, id)?.handle;
    for legacy in [false, true] {
        let mut file = tokio::fs::File::from_std(tempfile::tempfile().map_err(|e| e.to_string())?);
        file.write_all(b"fixture\0bytes")
            .await
            .map_err(|e| e.to_string())?;
        file.rewind().await.map_err(|e| e.to_string())?;
        let progress = files::Progress::default();
        files::copy(&h, "/test.txt", &mut file, true, legacy, &progress).await?;
        if progress.done.load(std::sync::atomic::Ordering::Relaxed) != 13 {
            return Err("Upload progress".into());
        }
        let mut result =
            tokio::fs::File::from_std(tempfile::tempfile().map_err(|e| e.to_string())?);
        let progress = files::Progress::default();
        files::copy(&h, "/test.txt", &mut result, false, legacy, &progress).await?;
        if progress.done.load(std::sync::atomic::Ordering::Relaxed) != 13 {
            return Err("Download progress".into());
        }
        result.rewind().await.map_err(|e| e.to_string())?;
        let mut bytes = Vec::new();
        result
            .read_to_end(&mut bytes)
            .await
            .map_err(|e| e.to_string())?;
        if bytes != b"fixture\0bytes" {
            return Err("File mismatch".into());
        }
    }
    for (legacy, upload) in [(false, false), (true, false), (false, true), (true, true)] {
        let mut file = tokio::fs::File::from_std(tempfile::tempfile().map_err(|e| e.to_string())?);
        if upload {
            file.set_len(8 * 1024 * 1024)
                .await
                .map_err(|e| e.to_string())?;
        }
        let cancel = async {
            loop {
                tokio::time::sleep(Duration::from_millis(10)).await;
                if files::transfer_status(id, false).is_some_and(|(done, _, _)| done > 0) {
                    files::transfer_status(id, true);
                    break;
                }
            }
        };
        let (result, _) = timeout(Duration::from_secs(5), async {
            tokio::join!(
                files::tracked(id, &h, "/slow.bin", &mut file, upload, legacy),
                cancel
            )
        })
        .await
        .map_err(|_| "Cancellation timeout")?;
        if result.err().as_deref()
            != Some(if upload {
                "Cancelled. A partial remote file may remain."
            } else {
                "Download cancelled."
            })
            || files::transfer_status(id, false).is_some()
        {
            return Err("Cancellation failed".into());
        }
    }
    let folder = tempfile::tempdir().map_err(|e| e.to_string())?;
    let source = folder.path().join("input.bin");
    let target = folder.path().join("output.bin");
    let bytes: Vec<u8> = (0..262144).map(|i| (i % 251) as u8).collect();
    tokio::fs::write(&source, &bytes)
        .await
        .map_err(|e| e.to_string())?;
    files::resume::transfer(id, &h, "fixture", "/resume.bin", &source, true).await?;
    let part = files::resume::part_path(&target, "fixture", "/resume.bin", 262144, 1700000000);
    tokio::fs::write(&part, &bytes[..131072])
        .await
        .map_err(|e| e.to_string())?;
    files::resume::transfer(id, &h, "fixture", "/resume.bin", &target, false).await?;
    if part.exists() || tokio::fs::read(target).await.map_err(|e| e.to_string())? != bytes {
        return Err("Resumed download mismatch".into());
    }
    for mode in ["local", "dynamic", "remote"] {
        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .map_err(|e| e.to_string())?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        let remote = mode == "remote";
        let rule = tunnels::Rule {
            mode: mode.into(),
            listen: port,
            host: if remote {
                "127.0.0.1"
            } else {
                "fixture.invalid"
            }
            .into(),
            port,
        };
        let mut socket = Some(listener);
        if !remote {
            socket.take();
        }
        tunnels::tunnels(tabs.clone(), id, "start".into(), rule.clone()).await?;
        let test = async {
            let mut s = if let Some(l) = socket {
                l.accept().await?.0
            } else {
                TcpStream::connect(("127.0.0.1", port)).await?
            };
            if mode == "dynamic" {
                s.write_all(b"\x05\x01\x00").await?;
                if s.read_u16().await? != 0x0500 {
                    return Err(std::io::Error::other("SOCKS negotiation"));
                }
                s.write_all(b"\x05\x01\x00\x03\x0ffixture.invalid\x00\x50")
                    .await?;
                let mut reply = [0; 10];
                s.read_exact(&mut reply).await?;
                if reply[1] != 0 {
                    return Err(std::io::Error::other("SOCKS failure"));
                }
            }
            s.write_all(b"ping").await?;
            let mut buf = [0; 4];
            s.read_exact(&mut buf).await?;
            if &buf != b"pong" {
                return Err(std::io::Error::other("Tunnel mismatch"));
            }
            Ok(())
        };
        timeout(Duration::from_secs(5), test)
            .await
            .map_err(|_| "Tunnel timeout")?
            .map_err(|e| e.to_string())?;
        if !tunnels::tunnels(tabs.clone(), id, "stop".into(), rule)
            .await?
            .is_empty()
        {
            return Err("Tunnel still active".into());
        }
    }
    Ok(())
}
