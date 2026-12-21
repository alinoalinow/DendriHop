use crate::session::Outcome;
use serde_json::{json, Value};
use winreg::{enums::HKEY_CURRENT_USER, RegKey};

fn decode(name: &str) -> String {
    let mut bytes = Vec::new();
    let mut rest = name.as_bytes();
    while let Some((&first, tail)) = rest.split_first() {
        if first == b'%' && tail.len() >= 2 {
            if let Some(value) = std::str::from_utf8(&tail[..2])
                .ok()
                .and_then(|hex| u8::from_str_radix(hex, 16).ok())
            {
                bytes.push(value);
                rest = &tail[2..];
                continue;
            }
        }
        bytes.push(first);
        rest = tail
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

fn read(root: RegKey) -> Vec<Value> {
    let mut items = Vec::new();
    for name in root.enum_keys().flatten() {
        let Ok(key) = root.open_subkey(&name) else {
            continue;
        };
        let text = |field: &str| key.get_value::<String, _>(field).unwrap_or_default();
        let number = |field: &str, default: u32| key.get_value::<u32, _>(field).unwrap_or(default);
        let host = text("HostName");
        if host.is_empty() || text("Protocol") != "ssh" {
            continue;
        }
        let term = text("TerminalType");
        let proxy = match number("ProxyMethod", 0) {
            0 => "",
            2 => "socks5",
            3 => "http",
            _ => "unsupported",
        };
        let size = number("FontHeight", 0);
        let keepalive = number("PingInterval", 0)
            .saturating_mul(60)
            .saturating_add(number("PingIntervalSecs", 0));
        items.push(json!({
            "name":decode(&name),"host":host,"port":number("PortNumber",22),"user":text("UserName"),
            "term":if matches!(term.as_str(),"xterm"|"vt100"|"linux"|"xterm-256color"){&term}else{"xterm-256color"},
            "pty":number("NoPTY",0)==0,"compression":number("Compression",0)!=0,
            "keepalive":keepalive.min(3600),"tcpKeepalive":number("TCPKeepalives",0)!=0,"nodelay":number("TCPNoDelay",1)!=0,
            "scrollback":number("ScrollbackLines",5000).min(50000),"blink":number("BlinkCur",0)!=0,
            "backspace":number("BackspaceIsDelete",1)==0,"convertEol":number("LFImpliesCR",0)!=0,
            "cursor":match number("CurType",0){1=>"underline",2=>"bar",_=>"block"},
            "fontSize":if (10..=26).contains(&size){size}else{0},
            "route":proxy,"proxyHost":text("ProxyHost"),"proxyPort":number("ProxyPort",8080),
            "keyPath":text("PublicKeyFile")
        }));
    }
    items
}
#[tauri::command]
pub fn putty_sessions() -> Outcome<Vec<Value>> {
    match RegKey::predef(HKEY_CURRENT_USER).open_subkey(r"Software\SimonTatham\PuTTY\Sessions") {
        Ok(root) => Ok(read(root)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(vec![]),
        Err(_) => Err("Cannot read PuTTY sessions for this Windows user.".into()),
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn registry_preview() {
        let user = RegKey::predef(HKEY_CURRENT_USER);
        let path = format!(r"Software\DendriHopTest-{}", std::process::id());
        let (root, state) = user.create_subkey(&path).unwrap();
        assert_eq!(state, winreg::enums::REG_CREATED_NEW_KEY);
        let (key, _) = root.create_subkey("Lab%20SSH").unwrap();
        key.set_value("HostName", &"localhost").unwrap();
        key.set_value("Protocol", &"ssh").unwrap();
        key.set_value("ProxyPassword", &"excluded").unwrap();
        key.set_value("PingInterval", &2u32).unwrap();
        let items = read(root);
        drop(key);
        user.delete_subkey_all(&path).unwrap();
        assert_eq!(items[0]["name"], "Lab SSH");
        assert_eq!(items[0]["keepalive"], 120);
        assert!(!items[0].to_string().contains("excluded"));
    }
}
