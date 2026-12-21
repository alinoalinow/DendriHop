use crate::{session::Outcome, Registry, Terminal};
use serial2::{FlowControl, Parity, SerialPort};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpStream,
    sync::mpsc,
    time::{timeout, Duration},
};

#[derive(serde::Deserialize)]
pub struct Settings {
    protocol: String,
    host: String,
    port: u16,
    baud: u32,
    bits: u8,
    stop: u8,
    parity: String,
    flow: String,
    crlf: bool,
    echo: bool,
    timeout: u64,
}
pub struct Console {
    serial: Option<std::sync::Arc<SerialPort>>,
    tx: mpsc::Sender<Vec<u8>>,
    rx: mpsc::Receiver<Vec<u8>>,
}
impl Console {
    pub fn input(&self, bytes: Vec<u8>) -> Outcome<()> {
        if bytes.len() > 65536 {
            return Err("Input exceeds 64 KiB".into());
        }
        self.tx
            .try_send(bytes)
            .map_err(|_| "Console closed or busy".into())
    }
    pub fn read(&mut self) -> Option<Vec<u8>> {
        match self.rx.try_recv() {
            Ok(v) => Some(v),
            Err(mpsc::error::TryRecvError::Empty) => Some(vec![]),
            Err(_) => None,
        }
    }
}
#[derive(Default)]
struct Telnet {
    state: u8,
    sub: Vec<u8>,
}
impl Telnet {
    fn decode(&mut self, bytes: &[u8]) -> (Vec<u8>, Vec<u8>) {
        let mut text = Vec::new();
        let mut reply = Vec::new();
        for &b in bytes {
            self.state = match self.state {
                0 if b == 255 => 255,
                0 => {
                    text.push(b);
                    0
                }
                255 => match b {
                    255 => {
                        text.push(255);
                        0
                    }
                    250 => {
                        self.sub.clear();
                        250
                    }
                    251..=254 => b,
                    _ => 0,
                },
                250 if b == 255 => 240,
                250 => {
                    if self.sub.len() < 64 {
                        self.sub.push(b)
                    }
                    250
                }
                240 if b == 240 => {
                    if self.sub == [24, 1] {
                        reply.extend_from_slice(b"\xff\xfa\x18\x00xterm\xff\xf0")
                    }
                    0
                }
                240 => 250,
                251 => {
                    reply.extend([255, if matches!(b, 1 | 3) { 253 } else { 254 }, b]);
                    0
                }
                253 => {
                    reply.extend([255, if matches!(b, 3 | 24) { 251 } else { 252 }, b]);
                    0
                }
                _ => 0,
            }
        }
        (text, reply)
    }
}
#[tauri::command]
pub fn ports() -> Outcome<Vec<String>> {
    SerialPort::available_ports()
        .map(|list| {
            list.into_iter()
                .map(|p| p.to_string_lossy().to_string())
                .collect()
        })
        .map_err(|e| e.to_string())
}
fn line_endings(bytes: Vec<u8>, crlf: bool) -> Vec<u8> {
    if !crlf {
        return bytes;
    }
    let mut out = Vec::with_capacity(bytes.len());
    for (i, &b) in bytes.iter().enumerate() {
        out.push(b);
        if b == 13 && bytes.get(i + 1) != Some(&10) {
            out.push(10)
        }
    }
    out
}
#[tauri::command]
pub async fn serial_control(id: u32, send_break: bool, tabs: Registry<'_>) -> Outcome<Vec<String>> {
    let port = match tabs.lock().unwrap().get(id)? {
        Terminal::Console(c) => c.serial.clone(),
        _ => None,
    }
    .ok_or("Select an active serial console.")?;
    tokio::task::spawn_blocking(move || {
        if send_break {
            port.set_break(true).map_err(|e| e.to_string())?;
            std::thread::sleep(Duration::from_millis(250));
            port.set_break(false).map_err(|e| e.to_string())?;
            return Ok(vec!["Break sent".to_string()]);
        }
        Ok([
            ("CTS", port.read_cts()),
            ("DSR", port.read_dsr()),
            ("CD", port.read_cd()),
            ("RI", port.read_ri()),
        ]
        .into_iter()
        .map(|(key, value)| {
            format!(
                "{key} {}",
                match value {
                    Ok(true) => "on",
                    Ok(false) => "off",
                    Err(_) => "unavailable",
                }
            )
        })
        .collect())
    })
    .await
    .map_err(|_| "Serial worker failed.")?
}
fn serial(c: &Settings) -> Outcome<SerialPort> {
    let name = c.host.to_uppercase();
    if !name
        .strip_prefix("COM")
        .is_some_and(|s| s.parse::<u16>().is_ok_and(|v| v > 0))
        || c.baud == 0
    {
        return Err("Invalid COM port or baud rate".into());
    }
    let mut port =
        SerialPort::open(name, c.baud).map_err(|e| format!("Cannot open serial port. {e}"))?;
    let mut config = port.get_configuration().map_err(|e| e.to_string())?;
    config.set_char_size(c.bits.try_into().map_err(|_| "Invalid data bits")?);
    config.set_stop_bits(c.stop.try_into().map_err(|_| "Invalid stop bits")?);
    config.set_parity(match c.parity.as_str() {
        "odd" => Parity::Odd,
        "even" => Parity::Even,
        "none" => Parity::None,
        _ => return Err("Invalid parity".into()),
    });
    config.set_flow_control(match c.flow.as_str() {
        "hardware" => FlowControl::RtsCts,
        "software" => FlowControl::XonXoff,
        "none" => FlowControl::None,
        _ => return Err("Invalid flow control".into()),
    });
    port.set_configuration(&config).map_err(|e| e.to_string())?;
    port.set_read_timeout(Duration::from_millis(25))
        .map_err(|e| e.to_string())?;
    port.set_write_timeout(Duration::from_secs(3))
        .map_err(|e| e.to_string())?;
    Ok(port)
}
#[tauri::command]
pub async fn open_console(settings: Settings, tabs: Registry<'_>) -> Outcome<u32> {
    let c = settings;
    let (tx, mut requests) = mpsc::channel::<Vec<u8>>(32);
    let (output, rx) = mpsc::channel(32);
    let mut device = None;
    if c.protocol == "Serial" {
        let (echo, crlf) = (c.echo, c.crlf);
        let port = tokio::task::spawn_blocking(move || serial(&c))
            .await
            .map_err(|_| "Serial worker failed")??;
        let port = std::sync::Arc::new(port);
        device = Some(port.clone());
        std::thread::spawn(move || {
            let mut buf = [0; 4096];
            while !requests.is_closed() {
                if let Ok(bytes) = requests.try_recv() {
                    let bytes = line_endings(bytes, crlf);
                    if echo && output.blocking_send(bytes.clone()).is_err() {
                        break;
                    }
                    if port.write_all(&bytes).is_err() {
                        break;
                    }
                }
                match port.read(&mut buf) {
                    Ok(0) => continue,
                    Ok(n) => {
                        if output.blocking_send(buf[..n].to_vec()).is_err() {
                            break;
                        }
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::TimedOut => continue,
                    _ => break,
                }
            }
        });
    } else {
        if !matches!(c.protocol.as_str(), "Telnet" | "GNS3" | "Raw TCP")
            || c.host.is_empty()
            || c.port == 0
            || !(1..=120).contains(&c.timeout)
        {
            return Err("Check protocol, host, port and timeout.".into());
        }
        let mut stream = timeout(
            Duration::from_secs(c.timeout),
            TcpStream::connect((c.host.as_str(), c.port)),
        )
        .await
        .map_err(|_| "Connection timed out")?
        .map_err(|e| e.to_string())?;
        let telnet = c.protocol != "Raw TCP";
        tokio::spawn(async move {
            let mut parser = Telnet::default();
            let mut buf = [0; 8192];
            loop {
                tokio::select! {
                    n=stream.read(&mut buf)=>{
                        let Ok(n)=n else{break};
                        if n==0{break}
                        let (data,reply)=if telnet{parser.decode(&buf[..n])}else{(buf[..n].to_vec(),vec![])};
                        if !reply.is_empty() && stream.write_all(&reply).await.is_err(){break}
                        if !data.is_empty() && output.send(data).await.is_err(){break}
                    }
                    data=requests.recv()=>{
                        let Some(data)=data else{break};
                        if c.echo && output.send(data.clone()).await.is_err(){break}
                        let mut bytes=Vec::new();
                        for b in line_endings(data,c.crlf){
                            bytes.push(b);

                            if b==255 && telnet{bytes.push(255)}
                        }
                        if !matches!(timeout(Duration::from_secs(10),stream.write_all(&bytes)).await,Ok(Ok(()))){break}
                    }
                }
            }
        });
    }
    tabs.lock().unwrap().insert(Terminal::Console(Console {
        serial: device,
        tx,
        rx,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_non_device_paths() {
        for name in ["", "COM0", "C:/file", "COM1/other", "COM65536"] {
            let settings = Settings {
                protocol: "Serial".into(),
                host: name.into(),
                port: 0,
                baud: 9600,
                bits: 8,
                stop: 1,
                parity: "none".into(),
                flow: "none".into(),
                crlf: false,
                echo: false,
                timeout: 3,
            };
            assert!(matches!(serial(&settings),Err(e) if e.starts_with("Invalid COM")));
        }
    }
    #[test]
    fn serial_line_endings() {
        assert_eq!(
            line_endings(b"one\rtwo\r\n".to_vec(), true),
            b"one\r\ntwo\r\n"
        );
        assert_eq!(line_endings(b"\r".to_vec(), false), b"\r");
    }
    #[test]
    fn fragmented_telnet() {
        let mut parser = Telnet::default();
        assert_eq!(parser.decode(b"hi\xff\xfb").0, b"hi");
        assert_eq!(
            parser.decode(b"\x01\xff\xfd\x18").1,
            b"\xff\xfd\x01\xff\xfb\x18"
        );
        assert_eq!(
            parser.decode(b"\xff\xfa\x18\x01\xff\xf0").1,
            b"\xff\xfa\x18\x00xterm\xff\xf0"
        );
        assert_eq!(parser.decode(b"\xff\xff").0, [255])
    }
}
