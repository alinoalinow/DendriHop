use crate::{profiles::dpapi, session::Outcome};
use rusqlite::{params, Connection, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;

#[derive(Serialize, Deserialize, Debug)]
#[serde(deny_unknown_fields)]
pub struct Note {
    kind: String,
    subject: String,
    body: String,
}

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "camelCase", deny_unknown_fields)]
pub enum Request {
    Read,
    Retention {
        days: i64,
        version: i64,
    },
    Save {
        id: Option<i64>,
        note: Note,
        version: i64,
    },
    Delete {
        id: i64,
        version: i64,
    },
}
#[derive(Serialize)]
struct Entry {
    id: i64,
    updated: i64,
    note: Note,
}
#[derive(Serialize)]
pub struct Book {
    days: i64,
    version: i64,
    entries: Vec<Entry>,
}
fn safe(note: &Note) -> bool {
    let s = format!("{}\n{}", note.subject, note.body);
    let lower = s.to_ascii_lowercase();
    matches!(
        note.kind.as_str(),
        "Note" | "Incident" | "Resolved" | "Workflow"
    ) && !note.subject.trim().is_empty()
        && note.subject.len() <= 240
        && !note.subject.contains('\n')
        && !note.body.trim().is_empty()
        && note.body.len() <= 6000
        && !s.chars().any(|c| {
            c != '\n'
                && (c.is_control() || matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))
        })
        && ![
            "private key-----",
            "bearer ",
            "ghp_",
            "sk-proj-",
            "authorization:",
            "github_pat_",
        ]
        .iter()
        .any(|k| lower.contains(k))
        && !lower.lines().any(|line| {
            [
                "password", "passwd", "token", "secret", "api_key", "api-key", "apikey",
            ]
            .iter()
            .any(|k| {
                line.split(k)
                    .skip(1)
                    .any(|v| v.trim_start().starts_with([':', '=']))
            })
        })
}
fn database(_: rusqlite::Error) -> String {
    "Journal database unavailable".into()
}
fn change(db: &mut Connection, request: Request, now: i64) -> Outcome<Book> {
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(database)?;
    tx.execute_batch("CREATE TABLE IF NOT EXISTS journal_policy(id INTEGER PRIMARY KEY,days INTEGER,version INTEGER);
 INSERT OR IGNORE INTO journal_policy VALUES(1,0,0);
 CREATE TABLE IF NOT EXISTS journal_items(id INTEGER PRIMARY KEY AUTOINCREMENT,updated INTEGER NOT NULL,data BLOB NOT NULL);").map_err(database)?;
    let (mut days, mut version): (i64, i64) = tx
        .query_row(
            "SELECT days,version FROM journal_policy WHERE id=1",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(database)?;
    let prune = |days: i64| {
        tx.execute(
            "DELETE FROM journal_items WHERE ?1=0 OR updated<=?2",
            params![days, now - days * 86400],
        )
        .map_err(database)
    };
    if !matches!(days, 0 | 7 | 30 | 90) {
        return Err("Invalid retention policy".into());
    }
    let removed = prune(days)?;
    let check = |v| {
        if version == v {
            Ok(())
        } else {
            Err("Journal changed elsewhere. Reopen it before editing.")
        }
    };
    let write = !matches!(request, Request::Read);
    match request {
        Request::Read => {}
        Request::Retention {
            days: n,
            version: v,
        } => {
            check(v)?;
            if !matches!(n, 0 | 7 | 30 | 90) {
                return Err("Invalid retention".into());
            }
            days = n;
            prune(days)?;
        }
        Request::Delete { id, version: v } => {
            check(v)?;
            if tx
                .execute("DELETE FROM journal_items WHERE id=?", [id])
                .map_err(database)?
                != 1
            {
                return Err("Entry unavailable".into());
            }
        }
        Request::Save {
            id,
            note,
            version: v,
        } => {
            check(v)?;
            if days == 0 {
                return Err("Enable local storage first".into());
            }
            if !safe(&note) {
                return Err("Check length, empty fields, control characters or possible credentials. Remove secrets before saving.".into());
            }
            let key = if let Some(id) = id {
                id
            } else {
                let n: i64 = tx
                    .query_row("SELECT count(*) FROM journal_items", [], |r| r.get(0))
                    .map_err(database)?;
                if n >= 100 {
                    return Err("100 entries reached. Delete an entry first.".into());
                }
                tx.execute(
                    "INSERT INTO journal_items(updated,data) VALUES(?,X'')",
                    [now],
                )
                .map_err(database)?;
                tx.last_insert_rowid()
            };
            let plain =
                zeroize::Zeroizing::new(serde_json::to_vec(&note).map_err(|_| "Invalid note")?);
            let data = dpapi(&plain, &format!("dh/journal/{key}/{now}"), true)?;
            if tx
                .execute(
                    "UPDATE journal_items SET updated=?,data=? WHERE id=?",
                    params![now, data.as_slice(), key],
                )
                .map_err(database)?
                != 1
            {
                return Err("Entry expired or deleted".into());
            }
        }
    }
    if write || removed > 0 {
        version += 1;
        tx.execute(
            "UPDATE journal_policy SET days=?,version=? WHERE id=1",
            params![days, version],
        )
        .map_err(database)?;
    }
    let mut entries = Vec::new();
    {
        let mut stmt = tx
            .prepare(
                "SELECT id,updated,data FROM journal_items ORDER BY updated DESC,id DESC LIMIT 100",
            )
            .map_err(database)?;
        let mut rows = stmt.query([]).map_err(database)?;
        while let Some(row) = rows.next().map_err(database)? {
            let id: i64 = row.get(0).map_err(database)?;
            let updated: i64 = row.get(1).map_err(database)?;
            let data: Vec<u8> = row.get(2).map_err(database)?;
            let plain = dpapi(&data, &format!("dh/journal/{id}/{updated}"), false)
                .map_err(|_| "Could not unlock journal entry")?;
            let note = serde_json::from_slice(&plain).map_err(|_| "Invalid journal entry")?;
            entries.push(Entry { id, updated, note })
        }
    }
    tx.commit().map_err(database)?;
    Ok(Book {
        days,
        version,
        entries,
    })
}
#[tauri::command]
pub async fn journal(app: tauri::AppHandle, request: Request) -> Outcome<Book> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<Mutex<Connection>>();
        let mut lock = db.lock().map_err(|_| "Database unavailable")?;
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(|_| "Clock unavailable")?
            .as_secs() as i64;
        change(&mut lock, request, now)
    })
    .await
    .map_err(|_| "Journal worker failed")?
}
#[cfg(test)]
mod tests {
    use super::*;
    fn note(body: &str) -> Note {
        Note {
            subject: "Gateway".into(),
            body: body.into(),
            kind: "Incident".into(),
        }
    }
    #[test]
    fn rejects_sensitive() {
        for s in [
            "token = x",
            "password: pass",
            "Bearer abc",
            "a\u{202e}b",
            "-----BEGIN OPENSSH PRIVATE KEY-----",
        ] {
            assert!(!safe(&note(s)))
        }
    }
    #[test]
    fn protected_retention() {
        let mut db = Connection::open_in_memory().unwrap();
        let save = |version| Request::Save {
            id: None,
            note: note("Check cable"),
            version,
        };
        assert!(change(&mut db, save(0), 1).is_err());
        change(
            &mut db,
            Request::Retention {
                version: 0,
                days: 7,
            },
            1,
        )
        .unwrap();
        let b = change(&mut db, save(1), 2).unwrap();
        assert_eq!(b.entries[0].note.body, "Check cable");
        let bytes: Vec<u8> = db
            .query_row("SELECT data FROM journal_items", [], |r| r.get(0))
            .unwrap();
        assert!(!bytes.windows(7).any(|s| s == b"Gateway"));
        assert!(change(&mut db, save(1), 3).is_err());
        assert!(change(&mut db, Request::Read, 2 + 7 * 86400)
            .unwrap()
            .entries
            .is_empty());
        change(&mut db, save(3), 700000).unwrap();
        let b = change(
            &mut db,
            Request::Retention {
                version: 4,
                days: 0,
            },
            700001,
        )
        .unwrap();
        assert!(b.entries.is_empty());
    }
}
