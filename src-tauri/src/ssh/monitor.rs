use super::*;
#[tauri::command]
pub async fn sample(id: u32, tabs: Registry<'_>) -> Outcome<String> {
    let handle = tools(&tabs, id)?.handle;
    timeout(Duration::from_secs(12), async move {
        let mut ch = handle
            .channel_open_session()
            .await
            .map_err(|e| e.to_string())?;
        ch.exec(true, include_str!("monitor.sh").replace('\r', ""))
            .await
            .map_err(|e| e.to_string())?;
        let mut buf = Vec::new();
        while let Some(msg) = ch.wait().await {
            match msg {
                ChannelMsg::Data { data } => {
                    if buf.len() + data.len() > 65536 {
                        return Err("Monitoring response too large".into());
                    }
                    buf.extend_from_slice(&data)
                }
                ChannelMsg::Failure => return Err("SSH exec denied".into()),
                ChannelMsg::ExitStatus { exit_status } if exit_status != 0 => {
                    return Err("Requires Linux, sh, awk and readable /proc".into())
                }
                ChannelMsg::Close => break,
                _ => {}
            }
        }
        if buf.is_empty() {
            return Err("No Linux metrics returned".into());
        }
        Ok(String::from_utf8_lossy(&buf).into_owned())
    })
    .await
    .map_err(|_| "SSH sampling timed out")?
}
