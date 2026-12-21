use crate::{
    profiles::{self, Db, Profile},
    session::Outcome,
    Registry, Terminal,
};
use russh::{
    client,
    keys::{HashAlg, PrivateKeyWithHashAlg, PublicKeyOrCertificate},
    Channel, ChannelMsg,
};
use serde::Serialize;
use std::{
    path::Path,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::{
    net::{lookup_host, TcpStream},
    sync::{mpsc, oneshot},
    time::timeout,
};
use zeroize::Zeroizing;

pub mod auth;
mod routes;
fn defaults() -> russh::Preferred {
    let mut list = russh::Preferred::default();
    list.key.to_mut().retain(|key| key.as_str() != "ssh-rsa");
    list
}
#[tauri::command]
pub fn algorithms() -> (Vec<String>, Vec<String>, Vec<String>) {
    let list = defaults();
    (
        list.kex
            .iter()
            .map(|n| n.as_ref().to_owned())
            .filter(|n| !n.starts_with("ext-info") && !n.starts_with("kex-strict"))
            .collect(),
        list.cipher.iter().map(|n| n.as_ref().to_owned()).collect(),
        list.key.iter().map(|n| n.as_str().to_owned()).collect(),
    )
}
fn prefer<T>(list: &mut [T], choice: &str, label: impl Fn(&T) -> &str) -> Outcome<()> {
    if choice.is_empty() {
        return Ok(());
    }
    let pos = list
        .iter()
        .position(|v| label(v) == choice)
        .ok_or("Unsupported SSH algorithm.")?;
    list[..=pos].rotate_right(1);
    Ok(())
}
pub fn config(p: &Profile) -> Outcome<client::Config> {
    let mut preferred = defaults();
    if p.kex.starts_with("ext-info") || p.kex.starts_with("kex-strict") {
        return Err("Invalid key exchange.".into());
    }
    prefer(preferred.kex.to_mut(), &p.kex, |n| n.as_ref())?;
    prefer(preferred.cipher.to_mut(), &p.cipher, |n| n.as_ref())?;
    prefer(preferred.key.to_mut(), &p.host_algorithm, |n| n.as_str())?;
    preferred.compression = if p.compression {
        vec![
            russh::compression::ZLIB_LEGACY,
            russh::compression::ZLIB,
            russh::compression::NONE,
        ]
        .into()
    } else {
        vec![russh::compression::NONE].into()
    };
    let mut cfg = client::Config {
        preferred,
        keepalive_interval: (p.keepalive > 0).then(|| Duration::from_secs(p.keepalive.into())),
        keepalive_max: p.retries.into(),
        nodelay: p.nodelay,
        ..Default::default()
    };
    let bytes = p.rekey_mib as usize * 1024 * 1024;
    cfg.limits = russh::Limits::new(bytes, bytes, Duration::from_secs(u64::from(p.rekey) * 60));
    Ok(cfg)
}

#[derive(Default, Serialize, Clone)]
pub struct Details {
    fingerprint: String,
    kex: String,
    cipher: String,
    key: String,
}
struct Jump {
    handle: client::Handle<Verify>,
    closed: oneshot::Receiver<()>,
}
pub mod files;
pub mod fixture;
pub mod monitor;
pub mod tunnels;
pub mod workflow;
type Handle = Arc<client::Handle<Verify>>;
#[derive(Clone)]
struct Tools {
    identity: String,
    handle: Handle,
    pool: tunnels::Pool,
}
fn tools(tabs: &Registry<'_>, id: u32) -> Outcome<Tools> {
    match tabs.lock().unwrap().get(id)? {
        Terminal::Ssh(remote) => Ok(remote.tools.clone()),
        _ => Err("Select an SSH session.".into()),
    }
}
struct Verify {
    pool: tunnels::Pool,
    closed: Option<oneshot::Sender<()>>,
    expected: Option<String>,
    info: Arc<Mutex<Details>>,
}
impl client::Handler for Verify {
    type Error = russh::Error;
    async fn server_channel_open_forwarded_tcpip(
        &mut self,
        channel: Channel<client::Msg>,
        address: &str,
        port: u32,
        _: &str,
        _: u32,
        reply: client::ChannelOpenHandle,
        _: &mut client::Session,
    ) -> Result<(), Self::Error> {
        if address == "127.0.0.1" {
            if let Some(tx) = self.pool.route(port) {
                if let Ok(permit) = tx.try_reserve() {
                    reply.accept().await;
                    permit.send(channel);
                }
            }
        }
        Ok(())
    }
    async fn channel_close(
        &mut self,
        _: russh::ChannelId,
        _: &mut client::Session,
    ) -> Result<(), Self::Error> {
        if let Some(done) = self.closed.take() {
            let _ = done.send(());
        }
        Ok(())
    }
    async fn check_server_key(
        &mut self,
        key: &PublicKeyOrCertificate,
    ) -> Result<bool, Self::Error> {
        let PublicKeyOrCertificate::PublicKey { key, .. } = key else {
            return Ok(false);
        };
        let fingerprint = key.fingerprint(HashAlg::Sha256).to_string();
        self.info.lock().unwrap().fingerprint = fingerprint.clone();
        Ok(self.expected.as_ref() == Some(&fingerprint))
    }
    async fn kex_done(
        &mut self,
        _: Option<&[u8]>,
        names: &russh::Names,
        _: &mut client::Session,
    ) -> Result<(), Self::Error> {
        let mut info = self.info.lock().unwrap();
        info.kex = names.kex.as_ref().into();
        info.cipher = names.client_cipher.as_ref().into();
        info.key = names.key.as_str().into();
        Ok(())
    }
}
enum Action {
    Input(String),
    Resize(u16, u16),
}
pub struct Remote {
    tools: Tools,
    tx: mpsc::Sender<Action>,
    rx: mpsc::Receiver<Vec<u8>>,
    _stop: oneshot::Sender<()>,
}
impl Remote {
    pub fn input(&self, text: String) -> Outcome<()> {
        if text.len() > 65536 {
            return Err("Input exceeds 64 KiB".into());
        }
        self.tx
            .try_send(Action::Input(text))
            .map_err(|_| "SSH input busy or disconnected.".into())
    }
    pub fn resize(&self, cols: u16, rows: u16) -> Outcome<()> {
        self.tx
            .try_send(Action::Resize(cols, rows))
            .map_err(|_| "SSH resize unavailable.".into())
    }
    pub fn read(&mut self) -> Option<Vec<u8>> {
        match self.rx.try_recv() {
            Ok(data) => Some(data),
            Err(mpsc::error::TryRecvError::Empty) => Some(vec![]),
            Err(_) => None,
        }
    }
    fn start(
        handle: client::Handle<Verify>,
        mut channel: Channel<client::Msg>,
        pty: bool,
        hop: Option<Jump>,
        pool: tunnels::Pool,
        identity: String,
    ) -> Self {
        let (tx, mut requests) = mpsc::channel(64);
        let (output, rx) = mpsc::channel(32);
        let handle = Arc::new(handle);
        let tools = Tools {
            identity,
            handle: handle.clone(),
            pool: pool.clone(),
        };
        let (stop, stopped) = oneshot::channel();
        tokio::spawn(async move {
            let relay = async {
                loop {
                    tokio::select! {
                        request=requests.recv()=>{
                            let result=match request{
                                Some(Action::Input(s))=>channel.data_bytes(s.into_bytes()).await,
                                Some(Action::Resize(w,h)) if pty=>channel.window_change(w.into(),h.into(),0,0).await,
                                Some(Action::Resize(..))=>continue,
                                None=>break,
                            };
                            if result.is_err(){break}
                        },
                        msg=channel.wait()=>match msg{
                            Some(ChannelMsg::Data{data}|ChannelMsg::ExtendedData{data,..})=>{
                                if output.send(data.to_vec()).await.is_err(){break}
                            },
                            Some(ChannelMsg::Eof|ChannelMsg::Close)|None=>break,
                            _=>{}
                        }
                    }
                }
            };
            tokio::select! { biased; _=stopped=>{}, _=relay=>{} }
            pool.clear();
            drop(output);
            // Give the inner SSH transport a chance to close before its carrier.
            let _ = timeout(Duration::from_secs(2), async {
                let _ = channel.close().await;
                let _ = handle
                    .disconnect(russh::Disconnect::ByApplication, "", "")
                    .await;
                if let Ok(owner) = Arc::try_unwrap(handle) {
                    let _ = owner.await;
                }
                if let Some(Jump {
                    handle: hop,
                    closed,
                }) = hop
                {
                    let _ = timeout(Duration::from_secs(1), closed).await;
                    let _ = hop
                        .disconnect(russh::Disconnect::ByApplication, "", "")
                        .await;
                    let _ = hop.await;
                }
            })
            .await;
        });
        Self {
            tx,
            rx,
            tools,
            _stop: stop,
        }
    }
}
async fn tcp(p: &Profile) -> Outcome<TcpStream> {
    let addresses: Vec<_> = lookup_host((p.host.as_str(), p.port))
        .await
        .map_err(|_| "Could not resolve the hostname.")?
        .filter(|addr| match p.ip.as_str() {
            "v4" => addr.is_ipv4(),
            "v6" => addr.is_ipv6(),
            _ => true,
        })
        .collect();
    if addresses.is_empty() {
        return Err("No addresses match this IP family.".into());
    }
    let stream = TcpStream::connect(&addresses[..])
        .await
        .map_err(|e| format!("TCP connection failed. {e}"))?;
    stream
        .set_nodelay(p.nodelay)
        .map_err(|_| "TCP_NODELAY failed.")?;
    socket2::SockRef::from(&stream)
        .set_keepalive(p.tcp_keepalive)
        .map_err(|_| "TCP keepalive failed.")?;
    Ok(stream)
}
async fn accepted(channel: &mut Channel<client::Msg>, reason: &str) -> Outcome<()> {
    match channel.wait().await {
        Some(ChannelMsg::Success) => Ok(()),
        _ => Err(reason.into()),
    }
}
async fn login(
    handle: &mut client::Handle<Verify>,
    p: &Profile,
    secret: Zeroizing<String>,
    questions: Option<&auth::Questions>,
) -> Outcome<()> {
    if p.auth == "interactive" {
        return auth::interactive(handle, p, questions.ok_or("Interactive jump unsupported.")?)
            .await;
    }
    if !p.auth.is_empty() {
        return auth::agent(handle, p).await;
    }
    let auth = if p.key_path.is_empty() {
        if secret.is_empty() {
            return Err("Enter a password.".into());
        }
        handle.authenticate_password(&p.user, secret.as_str()).await
    } else {
        let path = p.key_path.clone();
        let key = tokio::task::spawn_blocking(move || {
            let path = Path::new(&path);
            if !path
                .metadata()
                .is_ok_and(|m| m.is_file() && m.len() <= 1024 * 1024)
            {
                return Err("Select a readable local key file under 1 MiB.");
            }
            russh::keys::load_secret_key(path, (!secret.is_empty()).then_some(secret.as_str()))
                .map_err(|_| "Cannot read private key. Check format and passphrase.")
        })
        .await
        .map_err(|_| "Key reader failed.")??;
        let hash = if key.algorithm().is_rsa() {
            Some(
                handle
                    .best_supported_rsa_hash()
                    .await
                    .map_err(|_| "RSA negotiation failed.")?
                    .flatten()
                    .unwrap_or(HashAlg::Sha256),
            )
        } else {
            None
        };
        handle
            .authenticate_publickey(&p.user, PrivateKeyWithHashAlg::new(Arc::new(key), hash))
            .await
    }
    .map_err(|_| "SSH authentication interrupted.")?;
    if !auth.success() {
        return Err(
            "Authentication denied. Check username, credential and server authentication policy."
                .into(),
        );
    }
    Ok(())
}
async fn shell(
    handle: client::Handle<Verify>,
    p: &Profile,
    hop: Option<Jump>,
    pool: tunnels::Pool,
    key: &str,
) -> Outcome<Remote> {
    let mut channel = handle
        .channel_open_session()
        .await
        .map_err(|_| "Server refused the session channel.")?;
    if p.pty {
        channel
            .request_pty(true, &p.term, 90, 30, 0, 0, &[])
            .await
            .map_err(|_| "PTY request failed.")?;
        accepted(&mut channel, "Server refused the terminal request.").await?;
    }
    channel
        .request_shell(true)
        .await
        .map_err(|_| "Could not start shell.")?;
    accepted(&mut channel, "Server refused the interactive shell.").await?;
    Ok(Remote::start(
        handle,
        channel,
        p.pty,
        hop,
        pool,
        format!("{}@{}:{}|{}", p.user, p.host, p.port, key),
    ))
}

#[derive(Serialize)]
#[serde(tag = "status")]
pub enum ResultInfo {
    Verify { fingerprint: String },
    Connected { id: u32, details: Details },
}
#[derive(Default)]
pub struct Pending(Mutex<Option<(u32, oneshot::Sender<()>)>>);
#[tauri::command]
pub fn cancel_ssh(token: u32, pending: tauri::State<Pending>) {
    let mut slot = pending.0.lock().unwrap();
    if slot.as_ref().is_some_and(|(id, _)| *id == token) {
        if let Some((_, sender)) = slot.take() {
            let _ = sender.send(());
        }
    }
}
#[tauri::command]
pub async fn connect_ssh(
    profile: Profile,
    secret: String,
    stored: bool,
    approved: Option<String>,
    token: u32,
    db: Db<'_>,
    tabs: Registry<'_>,
    pending: tauri::State<'_, Pending>,
    questions: tauri::State<'_, auth::Questions>,
) -> Outcome<ResultInfo> {
    let secret = Zeroizing::new(secret);
    if secret.len() > 8192 {
        return Err("Credential too long.".into());
    }
    if tabs.lock().unwrap().sessions.len() >= 8 {
        return Err("Close a tab before opening another.".into());
    }
    profile.validate()?;
    let (sender, cancel) = oneshot::channel();
    {
        let mut slot = pending.0.lock().unwrap();
        if slot.is_some() {
            return Err("Another connection is pending.".into());
        }
        *slot = Some((token, sender));
    }
    let result = tokio::select! {
        biased;
        _=cancel=>Err("Connection cancelled.".into()),
        result=connect(profile,secret,stored,approved,db,tabs,&questions)=>result
    };
    let mut slot = pending.0.lock().unwrap();
    if slot.as_ref().is_some_and(|(id, _)| *id == token) {
        slot.take();
    }
    result
}
async fn connect(
    p: Profile,
    secret: Zeroizing<String>,
    stored: bool,
    approved: Option<String>,
    db: Db<'_>,
    tabs: Registry<'_>,
    questions: &auth::Questions,
) -> Outcome<ResultInfo> {
    let known = profiles::known(&db.lock().unwrap(), &p)?;
    let pin = (!p.pin.is_empty()).then_some(p.pin.clone());
    if known.is_some() && pin.is_some() && known != pin {
        return Err("Pinned fingerprint conflicts with the trusted host key.".into());
    }
    let expected = known.or(pin).or(approved);
    let info = Arc::new(Mutex::new(Details::default()));
    let pool = tunnels::Pool::default();
    let handler = Verify {
        pool: pool.clone(),
        closed: None,
        expected: expected.clone(),
        info: info.clone(),
    };
    let cfg = Arc::new(config(&p)?);
    let handshake = timeout(Duration::from_secs(p.timeout.into()), async {
        let (stream, hop) = routes::route(&p, &db).await?;
        client::connect_stream(cfg, stream, handler)
            .await
            .map(|handle| (handle, hop))
            .map_err(|e| format!("SSH negotiation failed. {e}"))
    })
    .await
    .map_err(|_| "Connection timed out.")?;
    let details = info.lock().unwrap().clone();
    if !details.fingerprint.is_empty() && expected.as_ref() != Some(&details.fingerprint) {
        if let Some(old) = expected {
            return Err(format!(
                "Host key changed. Connection blocked. Expected {old} • Received {}",
                details.fingerprint
            ));
        }
        return Ok(ResultInfo::Verify {
            fingerprint: details.fingerprint,
        });
    }
    let (mut handle, hop) = handshake?;
    if details.fingerprint.is_empty() {
        return Err("Missing server fingerprint.".into());
    }
    let password = {
        let db = db.lock().unwrap();
        profiles::trust(&db, &p, &details.fingerprint)?;
        if stored {
            profiles::unlock(&db, &p)?
        } else {
            secret
        }
    };
    let remote = timeout(Duration::from_secs(p.auth_timeout.into()), async {
        login(&mut handle, &p, password, Some(questions)).await?;
        shell(handle, &p, hop, pool, &details.fingerprint).await
    })
    .await
    .map_err(|_| "Authentication timed out.")??;

    let id = tabs.lock().unwrap().insert(Terminal::Ssh(remote))?;
    Ok(ResultInfo::Connected { id, details })
}
