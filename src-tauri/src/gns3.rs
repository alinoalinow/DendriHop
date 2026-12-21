use crate::session::Outcome;
use std::io::Read;
type Launch = (String, u16, String, String);
fn label(value: &str) -> String {
    value
        .chars()
        .filter(|c| !c.is_control() && !matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))
        .take(65)
        .collect()
}
fn parse(mut args: impl Iterator<Item = String>) -> Outcome<Option<Launch>> {
    if args.next().as_deref() != Some("--gns3") {
        return Ok(None);
    }
    let host = args.next().unwrap_or_default();
    let host = host.trim_matches(['[', ']']);
    if host.is_empty()
        || host.len() > 253
        || !host
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b".-:_".contains(&b))
    {
        return Err("Invalid GNS3 host. Check the console command.".into());
    }
    let port = args
        .next()
        .and_then(|s| s.parse::<u16>().ok())
        .filter(|p| *p > 0)
        .ok_or("Invalid GNS3 node port.")?;
    let node = label(&args.next().unwrap_or_default());
    let project = label(&args.next().unwrap_or_default());
    Ok(Some((host.into(), port, node, project)))
}
#[tauri::command]
pub fn gns3() -> Outcome<Option<Launch>> {
    parse(std::env::args().skip(1))
}
#[tauri::command]
pub fn console_command() -> Outcome<String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    Ok(format!(r#""{}" --gns3 "%h" "%p" "%d" "%P""#, exe.display()))
}
fn nodes(bytes: &[u8]) -> Outcome<Vec<Launch>> {
    let doc: serde_json::Value =
        serde_json::from_slice(bytes).map_err(|_| "Invalid GNS3 project JSON.")?;
    let project = label(doc["name"].as_str().unwrap_or_default());
    let list = doc
        .pointer("/topology/nodes")
        .and_then(|v| v.as_array())
        .ok_or("Missing topology nodes.")?;
    let mut result = Vec::new();
    for n in list {
        if n["console_type"] != "telnet" {
            continue;
        }
        let Some(port) = n["console"]
            .as_u64()
            .and_then(|p| u16::try_from(p).ok())
            .filter(|p| *p > 0)
        else {
            continue;
        };
        let host = if n["compute_id"] == "local" {
            "127.0.0.1"
        } else {
            ""
        };
        result.push((
            host.into(),
            port,
            label(n["name"].as_str().unwrap_or("Node")),
            project.clone(),
        ));
        if result.len() > 1000 {
            return Err("Project exceeds 1000 Telnet nodes.".into());
        }
    }
    if result.is_empty() {
        return Err(
            "No Telnet nodes with assigned ports. Start the nodes and save the project.".into(),
        );
    }
    Ok(result)
}
fn read_project(reader: impl Read) -> Outcome<Vec<Launch>> {
    const MAX: u64 = 8 * 1024 * 1024;
    let mut data = Vec::new();
    reader
        .take(MAX + 1)
        .read_to_end(&mut data)
        .map_err(|e| e.to_string())?;
    if data.len() as u64 > MAX {
        return Err("Topology exceeds 8 MiB.".into());
    }
    nodes(&data)
}
fn portable(file: impl Read + std::io::Seek) -> Outcome<Vec<Launch>> {
    let mut zip = zip::ZipArchive::new(file).map_err(|_| "Invalid portable GNS3 project.")?;
    if zip.len() > 10000 {
        return Err("Too many archive entries.".into());
    }
    let mut found = None;
    for item in zip.file_names() {
        let path = item.map_err(|_| "Invalid ZIP entry name")?;
        if path.to_ascii_lowercase().ends_with(".gns3")
            && found.replace(path.into_owned()).is_some()
        {
            return Err("Multiple topologies. Open the desired .gns3 file directly.".into());
        }
    }
    let name = found.ok_or("Archive has no .gns3 topology.")?;
    let topology = zip.by_name(&name).map_err(|_| "Cannot read topology.")?;
    read_project(topology)
}
#[tauri::command]
pub async fn project_nodes() -> Outcome<Option<Vec<Launch>>> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("GNS3 project", &["gns3", "gns3project"])
        .pick_file()
        .await
    else {
        return Ok(None);
    };
    tokio::task::spawn_blocking(move || {
        let f = std::fs::File::open(file.path()).map_err(|e| e.to_string())?;
        if file
            .path()
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("gns3project"))
        {
            if f.metadata().map_err(|e| e.to_string())?.len() > 256 * 1024 * 1024 {
                return Err("Archive exceeds 256 MiB. Open the topology separately.".into());
            }
            portable(f)
        } else {
            read_project(f)
        }
    })
    .await
    .map_err(|_| "Project reader failed.")?
    .map(Some)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn telnet_nodes_only() {
        let out=nodes(br#"{"name":"Lab","topology":{"nodes":[{"name":"R1","console_type":"telnet","console":5001,"compute_id":"local"},{"console_type":"telnet","console":5002},{"console_type":"vnc","console":5003},{"console_type":"telnet","console":0}]}}"#).unwrap();
        assert_eq!(out.len(), 2);
        assert_eq!(
            out[0],
            ("127.0.0.1".into(), 5001, "R1".into(), "Lab".into())
        );
        assert!(out[1].0.is_empty());
    }
    #[test]
    fn portable_project() {
        use std::io::{Cursor, Write};
        let mut archive = zip::ZipWriter::new(Cursor::new(Vec::new()));
        archive
            .start_file("lab/project.gns3", zip::write::SimpleFileOptions::default())
            .unwrap();
        archive
            .write_all(
                br#"{"topology":{"nodes":[{"console_type":"telnet","name":"R7","console":5010}]}}"#,
            )
            .unwrap();
        let data = archive.finish().unwrap().into_inner();
        assert_eq!(portable(Cursor::new(data)).unwrap()[0].2, "R7");
        assert!(portable(Cursor::new(b"bad archive")).is_err());
    }
    #[test]
    fn launch_review() {
        let args = |s: &str| parse(s.split_whitespace().map(str::to_string));
        assert!(args("--gns3 user@host 42").is_err());
        assert!(args("--gns3 host 0").is_err());
        assert_eq!(
            args("--gns3 [::1] 5001 R1 Lab").unwrap().unwrap(),
            ("::1".into(), 5001, "R1".into(), "Lab".into())
        );
    }
}
