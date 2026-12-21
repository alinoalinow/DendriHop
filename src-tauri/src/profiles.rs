use crate::session::Outcome;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::{
    ptr::{null, null_mut},
    sync::Mutex,
};
use tauri::State;
use windows_sys::Win32::{Foundation::LocalFree, Security::Cryptography::*};
use zeroize::{Zeroize, Zeroizing};

#[cfg(test)]
mod tests;

pub type Db<'a> = State<'a, Mutex<Connection>>;

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Profile {
    pub id: Option<i64>,
    pub name: String,
    pub folder: String,
    pub favorite: bool,
    pub host: String,
    pub port: u16,
    pub user: String,
    pub key_path: String,
    pub timeout: u32,
    pub auth_timeout: u32,
    pub keepalive: u32,
    pub retries: u8,
    pub ip: String,
    pub nodelay: bool,
    pub tcp_keepalive: bool,
    pub compression: bool,
    pub term: String,
    pub pty: bool,
    pub scrollback: u32,
    pub cursor: String,
    pub blink: bool,
    pub backspace: bool,
    pub convert_eol: bool,
    pub font_size: u8,
    pub palette: String,
    pub kex: String,
    pub cipher: String,
    pub host_algorithm: String,
    pub rekey: u32,
    #[serde(default = "default_rekey_size")]
    pub rekey_mib: u32,
    pub pin: String,
    #[serde(default)]
    pub auth: String,
    #[serde(default)]
    pub agent_pin: String,
    #[serde(default)]
    pub route: String,
    #[serde(default)]
    pub proxy_host: String,
    #[serde(default)]
    pub proxy_port: u16,
    #[serde(default)]
    pub jump: Option<i64>,
    #[serde(default)]
    pub disable_mouse: bool,
    #[serde(default)]
    pub disable_alt: bool,
    #[serde(default)]
    pub contrast: u8,
    #[serde(default)]
    pub line_height: u8,
}
fn default_rekey_size() -> u32 {
    1024
}
impl Profile {
    pub fn validate(&self) -> Outcome<()> {
        for value in [
            &self.name,
            &self.folder,
            &self.host,
            &self.user,
            &self.key_path,
            &self.pin,
        ] {
            if value.len() > 512
                || value.chars().any(|c| {
                    c.is_control() || matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}')
                })
            {
                return Err("Invalid profile text".into());
            }
        }
        let dns = self.host.len() <= 253
            && self.host.split('.').all(|part| {
                !part.is_empty()
                    && part.len() <= 63
                    && !part.starts_with('-')
                    && !part.ends_with('-')
                    && part.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
            });
        if !dns && self.host.parse::<std::net::IpAddr>().is_err() {
            return Err("Enter a hostname or IP address without a port.".into());
        }
        if self.user.trim().is_empty() || self.user.trim() != self.user || self.port == 0 {
            return Err("Enter a username and port between 1 and 65535.".into());
        }
        if !self.key_path.is_empty() {
            let bytes = self.key_path.as_bytes();
            if bytes.len() < 4
                || !bytes[0].is_ascii_alphabetic()
                || bytes[1] != b':'
                || !matches!(bytes[2], b'/' | b'\\')
                || self.key_path[2..].contains(':')
            {
                return Err("Use an absolute local drive path for the private key.".into());
            }
        }
        if !self.pin.is_empty()
            && !(self.pin.starts_with("SHA256:")
                && self.pin.len() == 50
                && self.pin[7..]
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'+' | b'/')))
        {
            return Err("Use an OpenSSH SHA256 fingerprint.".into());
        }
        if !(1..=120).contains(&self.timeout)
            || !(1..=300).contains(&self.auth_timeout)
            || self.keepalive > 3600
            || !(1..=10).contains(&self.retries)
            || self.scrollback > 50000
            || !(1..=1440).contains(&self.rekey)
            || !(1..=1024).contains(&self.rekey_mib)
            || !matches!(self.font_size, 0 | 10..=26)
            || !matches!(self.ip.as_str(), "auto" | "v4" | "v6")
            || !matches!(self.cursor.as_str(), "block" | "bar" | "underline")
            || !matches!(
                self.palette.as_str(),
                "" | "Graphite" | "Midnight" | "Paper"
            )
            || !matches!(
                self.term.as_str(),
                "xterm" | "xterm-256color" | "vt100" | "linux"
            )
        {
            return Err("Check advanced terminal and network settings.".into());
        }
        if !matches!(self.auth.as_str(), "" | "agent" | "pageant" | "interactive")
            || (!self.auth.is_empty() && !self.key_path.is_empty())
            || self.agent_pin.len() > 100
        {
            return Err("Invalid authentication settings.".into());
        }
        match self.route.as_str() {
            "" => {}
            "http" | "socks5"
                if self.proxy_port > 0
                    && !self.proxy_host.is_empty()
                    && self.proxy_host.len() <= 253
                    && self
                        .proxy_host
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b".-:".contains(&b)) => {}
            "jump" if self.jump.is_some() && self.jump != self.id => {}
            _ => {
                return Err("Choose a saved jump host or enter a valid proxy host and port.".into())
            }
        }
        if self.contrast > 21 || !matches!(self.line_height, 0 | 10..=20) {
            return Err("Invalid display settings.".into());
        }
        crate::ssh::config(self)?;
        Ok(())
    }
    fn binding(&self) -> String {
        serde_json::to_string(&(
            self.id,
            self.host.to_ascii_lowercase(),
            self.port,
            &self.user,
            &self.key_path,
            &self.pin,
        ))
        .unwrap()
    }
}

// Use the current Windows user's DPAPI scope and bind ciphertext to one login.
pub(crate) fn dpapi(input: &[u8], binding: &str, seal: bool) -> Outcome<Zeroizing<Vec<u8>>> {
    fn blob(data: &[u8]) -> CRYPT_INTEGER_BLOB {
        CRYPT_INTEGER_BLOB {
            cbData: data.len() as u32,
            pbData: data.as_ptr() as *mut u8,
        }
    }
    if input.is_empty() || input.len() > 32768 {
        return Err("Invalid credential length.".into());
    }
    let mut out = CRYPT_INTEGER_BLOB::default();
    let data = blob(input);
    let extra = blob(binding.as_bytes());
    unsafe {
        let success = if seal {
            CryptProtectData(
                &data,
                null(),
                &extra,
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        } else {
            CryptUnprotectData(
                &data,
                null_mut(),
                &extra,
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        };
        if success == 0 {
            return Err(
                "Windows could not unlock or protect this credential. Enter it again.".into(),
            );
        }
        let bytes = std::slice::from_raw_parts_mut(out.pbData, out.cbData as usize);
        let copy = Zeroizing::new(bytes.to_vec());
        bytes.zeroize();
        LocalFree(out.pbData as _);
        Ok(copy)
    }
}
pub fn init(db: &mut Connection, vault: &str) -> rusqlite::Result<()> {
    db.busy_timeout(std::time::Duration::from_secs(3))?;
    db.execute("ATTACH DATABASE ? AS vault", [vault])?;
    db.execute_batch(
        "PRAGMA main.secure_delete=ON; PRAGMA vault.secure_delete=ON; PRAGMA trusted_schema=OFF;",
    )?;
    let tx = db.transaction()?;
    tx.execute_batch("CREATE TABLE IF NOT EXISTS profiles(id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS vault.secrets(id INTEGER PRIMARY KEY, encrypted BLOB NOT NULL);
        CREATE TABLE IF NOT EXISTS hosts(host TEXT COLLATE NOCASE,port INTEGER, fingerprint TEXT NOT NULL, PRIMARY KEY(host,port));
        PRAGMA user_version=2;")?;
    tx.commit()
}
fn db_error(_: rusqlite::Error) -> String {
    "Profile database unavailable. Retry the operation.".into()
}
#[derive(Serialize)]
pub struct Saved {
    profile: Profile,
    stored: bool,
}
#[tauri::command]
pub fn profiles(db: Db) -> Outcome<Vec<Saved>> {
    let db = db.lock().unwrap();
    let mut query = db
        .prepare(
            "SELECT data,encrypted IS NOT NULL FROM profiles LEFT JOIN vault.secrets USING(id)",
        )
        .map_err(db_error)?;
    let rows = query
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, bool>(1)?))
        })
        .map_err(db_error)?;
    rows.map(|row| {
        let (json, stored) = row.map_err(db_error)?;
        Ok(Saved {
            profile: serde_json::from_str(&json).map_err(|_| "Invalid saved profile")?,
            stored,
        })
    })
    .collect()
}
pub fn has_secret(db: &Connection, p: &Profile) -> Outcome<bool> {
    db.query_row(
        "SELECT EXISTS(SELECT 1 FROM vault.secrets WHERE id=?)",
        [p.id],
        |r| r.get(0),
    )
    .map_err(db_error)
}
pub fn lookup(db: &Connection, id: i64) -> Outcome<Profile> {
    let json: String = db
        .query_row("SELECT data FROM profiles WHERE id=?", [id], |row| {
            row.get(0)
        })
        .map_err(|_| "Profile no longer available")?;
    serde_json::from_str(&json).map_err(|_| "Invalid profile".into())
}
pub fn unlock(db: &Connection, p: &Profile) -> Outcome<Zeroizing<String>> {
    let id = p.id.ok_or("Save this connection first.")?;
    if lookup(db, id)?.binding() != p.binding() {
        return Err("Login details changed. Re-enter the credential.".into());
    }
    let encrypted: Vec<u8> = db
        .query_row(
            "SELECT encrypted FROM vault.secrets WHERE id=?",
            [id],
            |r| r.get(0),
        )
        .map_err(|_| "No credential available.")?;
    let plain = dpapi(&encrypted, &p.binding(), false)?;
    Ok(Zeroizing::new(
        std::str::from_utf8(&plain)
            .map_err(|_| "Invalid credential")?
            .to_owned(),
    ))
}
pub fn save(
    db: &mut Connection,
    mut profile: Profile,
    secret: Zeroizing<String>,
    remember: bool,
) -> Outcome<Saved> {
    profile.validate()?;
    if remember && !profile.auth.is_empty() {
        return Err("Agent and interactive credentials cannot be saved.".into());
    }
    if profile.name.trim().is_empty() {
        return Err("Name the connection before saving.".into());
    }
    let tx = db.transaction().map_err(db_error)?;
    let id = match profile.id {
        Some(id) => {
            if lookup(&tx, id)?.binding() != profile.binding() {
                tx.execute("DELETE FROM vault.secrets WHERE id=?", [id])
                    .map_err(db_error)?;
            }
            id
        }
        None => {
            tx.execute("INSERT INTO profiles(data) VALUES('{}')", [])
                .map_err(db_error)?;
            tx.last_insert_rowid()
        }
    };
    profile.id = Some(id);
    tx.execute(
        "UPDATE profiles SET data=? WHERE id=?",
        params![serde_json::to_string(&profile).unwrap(), id],
    )
    .map_err(db_error)?;
    if !remember {
        tx.execute("DELETE FROM vault.secrets WHERE id=?", [id])
            .map_err(db_error)?;
    } else if !secret.is_empty() {
        if secret.len() > 8192 {
            return Err("Credential too long".into());
        }
        let encrypted = dpapi(secret.as_bytes(), &profile.binding(), true)?;
        tx.execute(
            "INSERT OR REPLACE INTO vault.secrets VALUES(?,?)",
            params![id, encrypted.as_slice()],
        )
        .map_err(db_error)?;
    } else {
        unlock(&tx, &profile)?;
    }
    tx.commit().map_err(db_error)?;
    Ok(Saved {
        profile,
        stored: remember,
    })
}
#[tauri::command]
pub fn save_profile(db: Db, profile: Profile, secret: String, remember: bool) -> Outcome<Saved> {
    save(
        &mut db.lock().unwrap(),
        profile,
        Zeroizing::new(secret),
        remember,
    )
}
#[tauri::command]
pub fn delete_profile(db: Db, id: i64) -> Outcome<()> {
    let mut db = db.lock().unwrap();
    let tx = db.transaction().map_err(db_error)?;
    tx.execute("DELETE FROM vault.secrets WHERE id=?", [id])
        .map_err(db_error)?;
    tx.execute("DELETE FROM profiles WHERE id=?", [id])
        .map_err(db_error)?;
    tx.commit().map_err(db_error)
}

pub fn known(db: &Connection, p: &Profile) -> Outcome<Option<String>> {
    db.query_row(
        "SELECT fingerprint FROM hosts WHERE host=? AND port=?",
        params![p.host, p.port],
        |r| r.get(0),
    )
    .optional()
    .map_err(db_error)
}
pub fn trust(db: &Connection, p: &Profile, fingerprint: &str) -> Outcome<()> {
    db.execute(
        "INSERT OR IGNORE INTO hosts VALUES(?,?,?)",
        params![p.host, p.port, fingerprint],
    )
    .map_err(db_error)?;
    if known(db, p)?.as_deref() != Some(fingerprint) {
        return Err("Host key changed during connection.".into());
    }
    Ok(())
}
#[tauri::command]
pub fn host_keys(db: Db) -> Outcome<Vec<(String, u16, String)>> {
    let db = db.lock().unwrap();
    let mut stmt = db
        .prepare("SELECT host,port,fingerprint FROM hosts ORDER BY host,port")
        .map_err(db_error)?;
    let rows = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .map_err(db_error)?;
    rows.collect::<Result<_, _>>().map_err(db_error)
}
#[tauri::command]
pub fn forget_host(db: Db, host: String, port: u16, fingerprint: String) -> Outcome<()> {
    let mut db = db.lock().unwrap();
    let tx = db.transaction().map_err(db_error)?;
    if tx
        .execute(
            "DELETE FROM hosts WHERE host=? AND port=? AND fingerprint=?",
            params![host, port, fingerprint],
        )
        .map_err(db_error)?
        != 1
    {
        return Err("Refresh the host list.".into());
    }
    tx.execute("DELETE FROM vault.secrets WHERE id IN (SELECT id FROM profiles WHERE json_extract(data,'$.host')=? COLLATE NOCASE AND json_extract(data,'$.port')=?)",params![host,port]).map_err(db_error)?;
    tx.commit().map_err(db_error)
}

#[test]
fn storage_privacy_defaults() {
    let mut db = Connection::open_in_memory().unwrap();
    init(&mut db, ":memory:").unwrap();
    for (sql, expected) in [
        ("PRAGMA main.secure_delete", 1),
        ("PRAGMA vault.secure_delete", 1),
        ("PRAGMA trusted_schema", 0),
    ] {
        assert_eq!(
            db.query_row(sql, [], |row| row.get::<_, i32>(0)).unwrap(),
            expected
        );
    }
}
