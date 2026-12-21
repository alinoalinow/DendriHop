use super::*;
use std::collections::HashMap;
use tokio::{
    io::{copy_bidirectional, AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    task::JoinSet,
};
type Incoming = Channel<client::Msg>;
#[derive(Clone, Serialize, serde::Deserialize)]
pub struct Rule {
    pub(super) mode: String,
    pub(super) listen: u16,
    pub(super) host: String,
    pub(super) port: u16,
}
struct Tunnel {
    rule: Rule,
    incoming: mpsc::Sender<Incoming>,
    job: tokio::task::JoinHandle<()>,
}
impl Drop for Tunnel {
    fn drop(&mut self) {
        self.job.abort()
    }
}
#[derive(Default, Clone)]
pub(super) struct Pool(Arc<Mutex<HashMap<(bool, u16), Tunnel>>>);
impl Pool {
    pub fn clear(&self) {
        self.0.lock().unwrap().clear()
    }
    pub fn route(&self, port: u32) -> Option<mpsc::Sender<Incoming>> {
        let port = u16::try_from(port).ok()?;
        self.0
            .lock()
            .unwrap()
            .get(&(true, port))
            .map(|t| t.incoming.clone())
    }
}
async fn socks(s: &mut TcpStream) -> std::io::Result<(String, u16)> {
    use std::io::Error;
    if s.read_u8().await? != 5 {
        return Err(Error::other("SOCKS5 expected"));
    }
    let mut methods = vec![0; s.read_u8().await? as usize];
    s.read_exact(&mut methods).await?;
    if !methods.contains(&0) {
        return Err(Error::other("Unsupported authentication"));
    }
    s.write_all(&[5, 0]).await?;
    if s.read_u16().await? != 0x0501 || s.read_u8().await? != 0 {
        return Err(Error::other("Expected CONNECT"));
    }
    let host = match s.read_u8().await? {
        1 => std::net::Ipv4Addr::from(s.read_u32().await?).to_string(),
        4 => std::net::Ipv6Addr::from(s.read_u128().await?).to_string(),
        3 => {
            let mut b = vec![0; s.read_u8().await? as usize];
            s.read_exact(&mut b).await?;
            String::from_utf8(b).map_err(Error::other)?
        }
        _ => return Err(Error::other("Unsupported address")),
    };
    Ok((host, s.read_u16().await?))
}
async fn forward(mut s: TcpStream, rule: Rule, handle: Handle) {
    let dynamic = rule.mode == "dynamic";
    let (host, port) = if dynamic {
        let Ok(Ok(addr)) = timeout(Duration::from_secs(10), socks(&mut s)).await else {
            return;
        };
        addr
    } else {
        (rule.host, rule.port)
    };
    let channel = timeout(
        Duration::from_secs(20),
        handle.channel_open_direct_tcpip(host, port.into(), "127.0.0.1", 0),
    )
    .await;
    if dynamic {
        let code = if matches!(channel, Ok(Ok(_))) { 0 } else { 5 };
        if s.write_all(&[5, code, 0, 1, 0, 0, 0, 0, 0, 0])
            .await
            .is_err()
        {
            return;
        }
    }
    if let Ok(Ok(channel)) = channel {
        let _ = copy_bidirectional(&mut s, &mut channel.into_stream()).await;
    }
}
#[tauri::command]
pub async fn tunnels(
    tabs: Registry<'_>,
    id: u32,
    action: String,
    rule: Rule,
) -> Outcome<Vec<Rule>> {
    let Tools { handle, pool, .. } = tools(&tabs, id)?;
    let remote = rule.mode == "remote";
    let key = (remote, rule.listen);
    let bind = "127.0.0.1";
    if action == "stop" {
        let removed = pool.0.lock().unwrap().remove(&key);
        if removed.is_some() && remote {
            handle
                .cancel_tcpip_forward(bind, rule.listen.into())
                .await
                .map_err(|_| "Remote cancellation failed. Disconnect to release the port.")?;
        }
    } else if action == "start" {
        if !matches!(rule.mode.as_str(), "local" | "remote" | "dynamic")
            || rule.listen == 0
            || (rule.mode != "dynamic" && (rule.host.is_empty() || rule.port == 0))
        {
            return Err("Specify valid forwarding ports and destination.".into());
        }
        let (incoming, mut rx) = mpsc::channel::<Incoming>(16);
        let listener = if remote {
            None
        } else {
            Some(
                TcpListener::bind((bind, rule.listen))
                    .await
                    .map_err(|e| e.to_string())?,
            )
        };
        let spec = rule.clone();
        let ssh = handle.clone();
        {
            let mut active = pool.0.lock().unwrap();
            if active.contains_key(&key) || active.len() >= 16 || handle.is_closed() {
                return Err("Port already in use, tunnel limit reached or session closed.".into());
            }
            let job = tokio::spawn(async move {
                let mut tasks = JoinSet::new();
                loop {
                    tokio::select! {
                        _=tasks.join_next(),if !tasks.is_empty()=>{},
                        accepted=async {listener.as_ref().unwrap().accept().await},if listener.is_some() && tasks.len()<32=>{
                            let Ok((socket,_))=accepted else{break};
                            tasks.spawn(forward(socket,spec.clone(),ssh.clone()));
                        }
                        item=rx.recv(),if remote && tasks.len()<32=>{
                            let Some(channel)=item else{break};
                            let dest=spec.clone();
                            tasks.spawn(async move{
                                if let Ok(mut socket)=TcpStream::connect((dest.host.as_str(),dest.port)).await{
                                    let _=copy_bidirectional(&mut socket,&mut channel.into_stream()).await;
                                }
                            });
                        }
                    }
                }
            });
            active.insert(
                key,
                Tunnel {
                    rule: rule.clone(),
                    incoming,
                    job,
                },
            );
        }
        if remote
            && handle
                .tcpip_forward(bind, rule.listen.into())
                .await
                .is_err()
        {
            pool.0.lock().unwrap().remove(&key);
            return Err("Remote forwarding refused.".into());
        }
    }
    let list = pool
        .0
        .lock()
        .unwrap()
        .values()
        .map(|t| t.rule.clone())
        .collect();
    Ok(list)
}
