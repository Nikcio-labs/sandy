use crate::sbx;
use sandy_external::sbx::ssh;
use serde::Serialize;
use std::fs::File;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{Emitter, Manager};
use tauri_plugin_dialog::DialogExt;

#[derive(Serialize)]
pub struct Directory {
    path: String,
    entries: Vec<Entry>,
}

#[derive(Serialize)]
struct Entry {
    name: String,
    directory: bool,
}

#[derive(Serialize)]
pub struct Preview {
    text: Option<String>,
    truncated: bool,
}

fn absolute(path: &str) -> Result<(), String> {
    if !path.starts_with('/') || path.contains('\0') {
        return Err("Enter an absolute sandbox path.".into());
    }
    Ok(())
}

fn parse_directory(bytes: &[u8]) -> Result<Directory, String> {
    let listing =
        std::str::from_utf8(bytes).map_err(|_| "Folder contains a non-UTF-8 filename.")?;
    let mut records = listing
        .strip_suffix('\0')
        .ok_or("Incomplete folder listing.")?
        .split('\0');
    let path = records.next().ok_or("Missing folder path.")?;
    absolute(path)?;
    let mut entries = Vec::new();
    for record in records {
        let (kind, name) = record.split_at_checked(1).ok_or("Invalid folder entry.")?;
        if name.is_empty() || name.contains('/') || matches!(name, "." | "..") {
            return Err("Invalid filename in folder listing.".into());
        }
        if matches!(kind, "d" | "f") {
            entries.push(Entry {
                name: name.into(),
                directory: kind == "d",
            });
        }
    }
    entries.sort_by(|a, b| b.directory.cmp(&a.directory).then(a.name.cmp(&b.name)));
    Ok(Directory {
        path: path.into(),
        entries,
    })
}

fn host(name: &str, path: &str) -> Result<String, String> {
    absolute(path)?;
    super::running(name)?;
    Ok(sbx::connection_info(name)?.host)
}

pub fn directory(name: &str, path: &str) -> Result<Directory, String> {
    let host = host(name, if path.is_empty() { "/" } else { path })?;
    parse_directory(&ssh::list(&host, path)?)
}

pub fn preview(name: &str, path: &str) -> Result<Preview, String> {
    const LIMIT: usize = 128 * 1024;
    let bytes = ssh::preview(&host(name, path)?, path, LIMIT + 1)?;
    Ok(Preview {
        text: (!bytes.contains(&0))
            .then(|| String::from_utf8_lossy(&bytes[..bytes.len().min(LIMIT)]).into_owned()),
        truncated: bytes.len() > LIMIT,
    })
}

pub fn download(app: &tauri::AppHandle, name: &str, path: &str) -> Result<bool, String> {
    absolute(path)?;
    let filename = path
        .rsplit('/')
        .next()
        .filter(|s| !s.is_empty() && !s.contains(['\\', ':']) && !matches!(*s, "." | ".."))
        .unwrap_or("download");
    let Some(target) = app
        .dialog()
        .file()
        .set_file_name(filename)
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let target = target.into_path().map_err(|e| e.to_string())?;
    let host = host(name, path)?;
    let temp = tempfile::NamedTempFile::new_in(target.parent().ok_or("Invalid destination.")?)
        .map_err(|e| e.to_string())?;
    ssh::download(&host, path, temp.reopen().map_err(|e| e.to_string())?)?;
    temp.persist(target).map_err(|e| e.to_string())?;
    Ok(true)
}

// Only the native picker and a one-use OS drop grant read access. The webview never supplies a local path.
#[derive(Default)]
pub struct DroppedFiles(Mutex<Option<(String, Vec<PathBuf>)>>);

impl DroppedFiles {
    pub fn record(app: &tauri::AppHandle, event: &tauri::DragDropEvent) {
        if let tauri::DragDropEvent::Drop { paths, .. } = event {
            let id = uuid::Uuid::new_v4().to_string();
            if let Ok(mut pending) = app.state::<Self>().0.lock() {
                *pending = Some((id.clone(), paths.clone()));
                let _ = app.emit_to("main", "desktop-drop", id);
            }
        }
    }

    fn take(&self, id: &str) -> Result<Vec<PathBuf>, String> {
        self.0
            .lock()
            .map_err(|_| "Drop unavailable.")?
            .take_if(|(key, _)| key == id)
            .map(|(_, files)| files)
            .ok_or_else(|| "Drop expired. Drop the files again.".into())
    }
}

pub fn upload(
    app: &tauri::AppHandle,
    name: &str,
    path: &str,
    drop_id: Option<String>,
) -> Result<usize, String> {
    let paths = match drop_id {
        Some(id) => app.state::<DroppedFiles>().take(&id)?,
        None => app
            .dialog()
            .file()
            .blocking_pick_files()
            .unwrap_or_default()
            .into_iter()
            .map(|file| file.into_path().map_err(|e| e.to_string()))
            .collect::<Result<Vec<_>, _>>()?,
    };
    if paths.is_empty() {
        return Ok(0);
    }
    let host = host(name, path)?;
    for local in &paths {
        if !local
            .symlink_metadata()
            .map_err(|e| e.to_string())?
            .is_file()
        {
            return Err("Choose regular files, not folders or links.".into());
        }
        let filename = local
            .file_name()
            .and_then(|s| s.to_str())
            .ok_or("Invalid filename.")?;
        let remote = format!("{}/{filename}", path.trim_end_matches('/'));
        ssh::upload(
            &host,
            &remote,
            File::open(local).map_err(|e| e.to_string())?,
        )?;
    }
    Ok(paths.len())
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn listing_requires_complete_records_and_preserves_unusual_names() {
        let dir = parse_directory(b"/root\0fnotes\n '1'\0dsrc\0llink\0").unwrap();
        assert_eq!(dir.entries.len(), 2);
        assert!(dir.entries[0].directory);
        assert_eq!(dir.entries[1].name, "notes\n '1'");
        for bad in [
            "/home\0ffile",
            "noise\n/home\0",
            "/home\0d..\0",
            "/home\0fa/b\0",
        ] {
            assert!(parse_directory(bad.as_bytes()).is_err());
        }
    }

    #[test]
    fn drop_grants_are_single_use_and_bound_to_the_event() {
        let files = DroppedFiles(Mutex::new(Some(("key".into(), vec!["a".into()]))));
        assert!(files.take("other").is_err());
        assert_eq!(files.take("key").unwrap(), [PathBuf::from("a")]);
        assert!(files.take("key").is_err());
    }
}
