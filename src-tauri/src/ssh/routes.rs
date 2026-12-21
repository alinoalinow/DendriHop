use super::*;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};

pub trait Transport: AsyncRead + AsyncWrite + Send + Unpin {}
impl<T: AsyncRead + AsyncWrite + Send + Unpin> Transport for T {}

async fn negotiate(s: &mut TcpStream, p: &Profile) -> std::io::Result<()> {
    use std::io::Error;
    if p.route == "http" {
        let host = if p.host.contains(':') {
            format!("[{}]", p.host)
        } else {
            p.host.clone()
        };
        let target = format!("{host}:{}", p.port);
        s.write_all(format!("CONNECT {target} HTTP/1.1\r\nHost: {target}\r\n\r\n").as_bytes())
            .await?;
        let mut header = Vec::new();
        while !header.ends_with(b"\r\n\r\n") {
            if header.len() >= 16384 {
                return Err(Error::other("Proxy header too large"));
            }
            header.push(s.read_u8().await?);
        }
        let text = String::from_utf8_lossy(&header);
        if !text.starts_with("HTTP/1.") || text.split_ascii_whitespace().nth(1) != Some("200") {
            return Err(Error::other("HTTP CONNECT rejected"));
        }
    } else {
        s.write_all(&[5, 1, 0]).await?;
        if s.read_u16().await? != 0x0500 {
            return Err(Error::other("SOCKS5 requires anonymous access"));
        }
        let mut request = vec![5, 1, 0];
        match p.host.parse::<std::net::IpAddr>() {
            Ok(std::net::IpAddr::V4(ip)) => {
                request.push(1);
                request.extend(ip.octets())
            }
            Ok(std::net::IpAddr::V6(ip)) => {
                request.push(4);
                request.extend(ip.octets())
            }
            Err(_) => {
                request.extend([3, p.host.len() as u8]);
                request.extend(p.host.as_bytes())
            }
        }
        request.extend(p.port.to_be_bytes());
        s.write_all(&request).await?;
        if s.read_u16().await? != 0x0500 || s.read_u8().await? != 0 {
            return Err(Error::other("SOCKS5 connection rejected"));
        }
        let len = match s.read_u8().await? {
            1 => 4,
            4 => 16,
            3 => s.read_u8().await? as usize,
            _ => return Err(Error::other("Bad proxy address")),
        };
        s.read_exact(&mut vec![0; len + 2]).await?;
    }
    Ok(())
}
pub(super) async fn route(p: &Profile, db: &Db<'_>) -> Outcome<(Box<dyn Transport>, Option<Jump>)> {
    if p.route == "jump" {
        let (jump, expected, secret) = {
            let db = db.lock().unwrap();
            let jump = profiles::lookup(&db, p.jump.ok_or("Select a jump host.")?)?;
            jump.validate()?;
            if !jump.route.is_empty() || jump.auth == "interactive" {
                return Err("Use a direct, non-interactive SSH profile for the jump host.".into());
            }
            let expected = profiles::known(&db, &jump)?
                .ok_or("Connect directly to the jump host first and verify its fingerprint.")?;
            if !jump.pin.is_empty() && jump.pin != expected {
                return Err("Jump host pin conflicts with its trusted key.".into());
            }
            let secret = if jump.auth.is_empty()
                && (jump.key_path.is_empty() || profiles::has_secret(&db, &jump)?)
            {
                profiles::unlock(&db, &jump)?
            } else {
                Zeroizing::default()
            };
            (jump, expected, secret)
        };
        let (done, closed) = oneshot::channel();
        let handler = Verify {
            pool: Default::default(),
            closed: Some(done),
            expected: Some(expected),
            info: Default::default(),
        };
        let mut hop = client::connect_stream(Arc::new(config(&jump)?), tcp(&jump).await?, handler)
            .await
            .map_err(|_| "Jump host negotiation or host key verification failed.")?;
        login(&mut hop, &jump, secret, None).await?;
        let tunnel = hop
            .channel_open_direct_tcpip(&p.host, p.port.into(), "127.0.0.1", 0)
            .await
            .map_err(|_| "Jump host refused forwarding to the destination.")?;
        return Ok((
            Box::new(tunnel.into_stream()),
            Some(Jump {
                handle: hop,
                closed,
            }),
        ));
    }
    let mut endpoint = p.clone();
    if !p.route.is_empty() {
        endpoint.host = p.proxy_host.clone();
        endpoint.port = p.proxy_port
    }
    let mut stream = tcp(&endpoint).await?;
    if !p.route.is_empty() {
        negotiate(&mut stream, p)
            .await
            .map_err(|e| format!("Proxy failed. {e}"))?
    }
    Ok((Box::new(stream), None))
}
