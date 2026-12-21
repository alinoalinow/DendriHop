use super::*;

use std::{
    os::windows::{ffi::OsStrExt, fs::OpenOptionsExt, io::AsRawHandle},
    path::{Path, PathBuf},
};

use windows_sys::Win32::Storage::FileSystem::*;

fn reason(e: impl std::fmt::Display) -> String {
    e.to_string()
}

pub(in crate::ssh) fn part_path(
    target: &Path,
    identity: &str,
    path: &str,
    size: u64,
    mtime: u32,
) -> PathBuf {
    let key = Sha256::digest(format!("{identity}\0{path}\0{size}\0{mtime}").as_bytes());
    let mut name = target.as_os_str().to_owned();
    name.push(format!(
        ".{:02x}.dendrihop.part",
        u64::from_be_bytes(key[..8].try_into().unwrap())
    ));
    name.into()
}
fn local_part(path: &Path) -> Outcome<tokio::fs::File> {
    let file = std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .share_mode(0)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path)
        .map_err(reason)?;
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // Inspect the exclusive handle itself to reject redirected or shared partials.
    if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0
        || info.nNumberOfLinks != 1
        || info.dwFileAttributes & (FILE_ATTRIBUTE_REPARSE_POINT | FILE_ATTRIBUTE_DIRECTORY) != 0
    {
        return Err("Unsafe partial file. Choose a new destination.".into());
    }
    Ok(tokio::fs::File::from_std(file))
}
fn publish(part: &Path, target: &Path) -> Outcome<()> {
    let wide = |p: &Path| p.as_os_str().encode_wide().chain([0]).collect::<Vec<_>>();
    // MoveFileW fails if another file was created at the selected path.
    if unsafe { MoveFileW(wide(part).as_ptr(), wide(target).as_ptr()) } == 0 {
        return Err(std::io::Error::last_os_error().to_string());
    }
    Ok(())
}

async fn check_prefix<A, B>(
    local: &mut A,
    remote: &mut B,
    offset: u64,
    progress: &Progress,
) -> Outcome<()>
where
    A: tokio::io::AsyncRead + tokio::io::AsyncSeek + Unpin,
    B: tokio::io::AsyncRead + tokio::io::AsyncSeek + Unpin,
{
    // Include the complete verified prefix in the final digest.
    let mut a = vec![0; 32768];
    let mut b = vec![0; 32768];
    let mut pos = 0;
    while pos < offset {
        let n = (offset - pos).min(32768) as usize;
        local.read_exact(&mut a[..n]).await.map_err(reason)?;
        remote.read_exact(&mut b[..n]).await.map_err(reason)?;
        if a[..n] != b[..n] {
            return Err("Partial file differs from source. Choose a new name.".into());
        }
        progress.hash.lock().unwrap().update(&a[..n]);
        pos += n as u64;
    }
    Ok(())
}

pub(in crate::ssh) async fn transfer(
    id: u32,
    h: &Handle,
    identity: &str,
    path: &str,
    local: &Path,
    upload: bool,
) -> Outcome<(u64, String)> {
    if path.ends_with(".dendrihop.part") {
        return Err("Select the original filename, without the partial suffix.".into());
    }
    run_job(
        id,
        "Stopped. Choose the same files in resumable mode to continue.",
        |progress| async move {
            let fs = sftp(h).await?;
            if upload {
                if fs.try_exists(path).await.map_err(reason)? {
                    return Err("Remote destination already exists.".into());
                }
                let mut input = tokio::fs::File::open(local).await.map_err(reason)?;
                let size = input.metadata().await.map_err(reason)?.len();
                let part = format!("{path}.dendrihop.part");
                let flags = OpenFlags::READ | OpenFlags::WRITE;
                let flags = if fs.try_exists(&part).await.map_err(reason)? {
                    let md = fs.symlink_metadata(&part).await.map_err(reason)?;
                    if !md.is_regular() {
                        return Err("Remote partial must be a regular file.".into());
                    }
                    flags
                } else {
                    flags | OpenFlags::CREATE | OpenFlags::EXCLUDE
                };
                let mut dest = fs.open_with_flags(&part, flags).await.map_err(reason)?;
                let offset = dest
                    .metadata()
                    .await
                    .map_err(reason)?
                    .size
                    .ok_or("Missing remote size")?;
                if offset > size {
                    return Err("Partial exceeds source size.".into());
                }
                check_prefix(&mut input, &mut dest, offset, &progress).await?;
                progress.done.store(offset, Ordering::Relaxed);
                pump(&mut input, &mut dest, Some(size), &progress)
                    .await
                    .map_err(reason)?;
                dest.close().await.map_err(reason)?;
                if fs.try_exists(path).await.map_err(reason)? {
                    return Err("Destination appeared during upload.".into());
                }
                verify_local(&mut input, &progress).await?;
                verify_remote(&fs, &part, &progress).await?;
                fs.rename(part, path).await.map_err(reason)?;
                Ok(size)
            } else {
                if local.try_exists().map_err(reason)? {
                    return Err("Choose an unused local filename.".into());
                }
                let mut src = fs.open(path).await.map_err(reason)?;
                let md = src.metadata().await.map_err(reason)?;
                let size = md.size.ok_or("Server must provide a file size.")?;
                let part = part_path(
                    local,
                    identity,
                    path,
                    size,
                    md.mtime.ok_or("Server must provide a modification time.")?,
                );
                let mut output = local_part(&part)?;
                let offset = output.metadata().await.map_err(reason)?.len();
                if offset > size {
                    return Err("Partial exceeds source size.".into());
                }
                check_prefix(&mut output, &mut src, offset, &progress).await?;
                progress.done.store(offset, Ordering::Relaxed);
                pump(&mut src, &mut output, Some(size), &progress)
                    .await
                    .map_err(reason)?;
                let after = src.metadata().await.map_err(reason)?;
                if md.size != after.size || md.mtime != after.mtime {
                    return Err("Source changed during download.".into());
                }
                output.sync_all().await.map_err(reason)?;
                verify_local(&mut output, &progress).await?;
                drop(output);
                publish(&part, local)?;
                Ok(size)
            }
        },
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn prefix_and_offset() {
        let bytes = vec![1u8; 160000];
        for changed in [50000, 149999] {
            let mut a = std::io::Cursor::new(bytes.clone());
            let mut b = std::io::Cursor::new(bytes.clone());
            check_prefix(&mut a, &mut b, 150000, &Progress::default())
                .await
                .unwrap();
            assert_eq!((a.position(), b.position()), (150000, 150000));
            b.get_mut()[changed] = 0;
            a.set_position(0);
            b.set_position(0);
            assert!(check_prefix(&mut a, &mut b, 150000, &Progress::default())
                .await
                .is_err());
        }
    }
    #[test]
    fn protected_destination() {
        let dir = tempfile::tempdir().unwrap();
        let dest = dir.path().join("download");
        let part = part_path(&dest, "key", "/file", 5, 0);
        assert_ne!(part, part_path(&dest, "other", "/file", 5, 0));
        std::fs::write(&dest, b"original").unwrap();
        std::fs::write(&part, b"other").unwrap();
        assert!(publish(&part, &dest).is_err());
        assert_eq!(std::fs::read(&dest).unwrap(), b"original");
    }
}
