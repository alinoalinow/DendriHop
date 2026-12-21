use crate::{profiles::dpapi, session::Outcome};
use rusqlite::{params, Connection, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::Manager;

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "camelCase", deny_unknown_fields)]
pub enum Request {
    List,
    Save { target: String, text: String },
    Read { id: i64 },
    Delete { id: i64 },
}
#[derive(Serialize, Debug)]
pub struct Shelf {
    entries: Vec<(i64, String, i64)>,
    text: Option<String>,
}
fn failure(_: rusqlite::Error) -> String {
    "Backup database unavailable".into()
}
fn binding(id: i64, target: &str, stamp: i64) -> String {
    format!("dh/config/{id}/{stamp}/{target}")
}
fn run(db: &mut Connection, request: Request) -> Outcome<Shelf> {
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(failure)?;
    tx.execute_batch("CREATE TABLE IF NOT EXISTS config_versions(id INTEGER PRIMARY KEY AUTOINCREMENT,target TEXT NOT NULL,stamp INTEGER NOT NULL,data BLOB NOT NULL)").map_err(failure)?;
    let mut text = None;
    match request {
        Request::List => {}
        Request::Save { target, text: body } => {
            let body = zeroize::Zeroizing::new(body);
            if target.trim().is_empty()
                || target.len() > 400
                || target.chars().any(char::is_control)
                || body.trim().is_empty()
                || body.len() > 24576
                || body.split('\n').count() > 1200
                || body.chars().any(|c| {
                    (c.is_control() && c != '\n' && c != '\t')
                        || matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}')
                })
            {
                return Err(
                    "Use a named device and plain text up to 24 KiB and 1,200 lines.".into(),
                );
            }
            if tx
                .query_row("SELECT count(*) FROM config_versions", [], |r| {
                    r.get::<_, i64>(0)
                })
                .map_err(failure)?
                >= 200
            {
                return Err("Backup limit reached. Delete an older version first.".into());
            }
            tx.execute(
                "INSERT INTO config_versions(target,stamp,data) VALUES(?,unixepoch(),X'')",
                [&target],
            )
            .map_err(failure)?;
            let id = tx.last_insert_rowid();
            let stamp = tx
                .query_row("SELECT stamp FROM config_versions WHERE id=?", [id], |r| {
                    r.get(0)
                })
                .map_err(failure)?;
            let encrypted = dpapi(body.as_bytes(), &binding(id, &target, stamp), true)?;
            if encrypted.len() > 32768 {
                return Err("Protected backup is too large".into());
            }
            tx.execute(
                "UPDATE config_versions SET data=? WHERE id=?",
                params![encrypted.as_slice(), id],
            )
            .map_err(failure)?;
        }
        Request::Read { id } => {
            let (target, stamp, blob): (String, i64, Vec<u8>) = tx
                .query_row(
                    "SELECT target,stamp,data FROM config_versions WHERE id=?",
                    [id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .map_err(|_| "Backup unavailable. Reopen Backups.")?;
            let plain = dpapi(&blob, &binding(id, &target, stamp), false)
                .map_err(|_| "Could not unlock this backup")?;
            text = Some(
                std::str::from_utf8(&plain)
                    .map_err(|_| "Invalid backup")?
                    .to_owned(),
            );
        }
        Request::Delete { id } => {
            if tx
                .execute("DELETE FROM config_versions WHERE id=?", [id])
                .map_err(failure)?
                != 1
            {
                return Err("Backup already removed".into());
            }
        }
    }
    let entries = {
        let mut stmt = tx
            .prepare("SELECT id,target,stamp FROM config_versions ORDER BY id DESC LIMIT 200")
            .map_err(failure)?;
        let rows = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .map_err(failure)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(failure)?
    };
    tx.commit().map_err(failure)?;
    Ok(Shelf { entries, text })
}
#[tauri::command]
pub async fn configs(app: tauri::AppHandle, request: Request) -> Outcome<Shelf> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<Mutex<Connection>>();
        let mut lock = db.lock().map_err(|_| "Database unavailable")?;
        run(&mut lock, request)
    })
    .await
    .map_err(|_| "Backup worker failed")?
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn backup_roundtrip_and_binding() {
        let mut db = Connection::open_in_memory().unwrap();
        let saved = run(
            &mut db,
            Request::Save {
                target: "Lab".into(),
                text: "hostname router".into(),
            },
        )
        .unwrap();
        assert!(saved.text.is_none());
        let id = saved.entries[0].0;
        assert_eq!(
            run(&mut db, Request::Read { id }).unwrap().text.unwrap(),
            "hostname router"
        );
        db.execute("UPDATE config_versions SET target='Other'", [])
            .unwrap();
        assert!(run(&mut db, Request::Read { id }).is_err());
        assert!(run(&mut db, Request::Delete { id })
            .unwrap()
            .entries
            .is_empty());
        assert!(run(&mut db, Request::Read { id }).is_err());
    }
    #[test]
    fn backup_limits() {
        let mut db = Connection::open_in_memory().unwrap();
        for text in [
            " ".into(),
            "x".repeat(24577),
            "n\n".repeat(1200),
            "x\u{202e}".into(),
        ] {
            assert!(run(
                &mut db,
                Request::Save {
                    target: "lab".into(),
                    text
                }
            )
            .is_err())
        }
        assert!(run(&mut db, Request::List).unwrap().entries.is_empty())
    }
}
