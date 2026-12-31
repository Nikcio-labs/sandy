use crate::sbx;
use sandy_external::sbx::ssh;
use serde::Serialize;
use std::fs::File;
use std::io::{Seek, Write};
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
    image: Option<String>,
    truncated: bool,
}

#[derive(Serialize)]
pub struct FileProperties {
    name: String,
    path: String,
    directory: bool,
    kind: String,
    size: u64,
    permissions: String,
    mode: String,
    owner: String,
    group: String,
    modified: Option<i64>,
    created: Option<i64>,
    item_count: Option<u64>,
    image: Option<super::metadata::ImageProperties>,
}

fn absolute(path: &str) -> Result<(), String> {
    if !path.starts_with('/') || path.contains('\0') {
        return Err("Enter an absolute sandbox path.".into());
    }
    Ok(())
}

fn validate_entry_name(name: &str) -> Result<(), String> {
    if name.is_empty()
        || name.len() > 255
        || matches!(name, "." | "..")
        || name.contains(['/', '\0'])
        || name.chars().any(char::is_control)
    {
        return Err("Enter a valid file or folder name.".into());
    }
    Ok(())
}

pub(super) fn validate_target_path(path: &str) -> Result<(), String> {
    absolute(path)?;
    if path == "/" || path.ends_with('/') {
        return Err("Choose a file or folder inside the sandbox.".into());
    }
    if path[1..]
        .split('/')
        .any(|segment| segment.is_empty() || matches!(segment, "." | ".."))
    {
        return Err("Enter a valid sandbox path.".into());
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
    let target = if path.is_empty() {
        sbx::run_capture_read(&sandy_external::sbx::commands::workspace_directory(name).arg_refs())
            .ok()
            .map(|raw| raw.trim().to_owned())
            .filter(|ws| ws.starts_with('/') && !ws.chars().any(char::is_control))
            .unwrap_or_default()
    } else {
        path.to_owned()
    };
    parse_directory(&ssh::list(&host, &target)?)
}

const IMAGE_LIMIT: usize = 8 * 1024 * 1024;
const TEXT_LIMIT: usize = 1024 * 1024;

fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0];
        let b1 = chunk.get(1).copied().unwrap_or(0);
        let b2 = chunk.get(2).copied().unwrap_or(0);
        out.push(TABLE[(b0 >> 2) as usize] as char);
        out.push(TABLE[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[(((b1 & 0x0f) << 2) | (b2 >> 6)) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(b2 & 0x3f) as usize] as char
        } else {
            '='
        });
    }
    out
}

fn content(bytes: Vec<u8>, path: &str) -> Preview {
    if let Some(mime) = super::metadata::detect_image_mime(&bytes, path) {
        let truncated = bytes.len() > IMAGE_LIMIT;
        return Preview {
            image: (!truncated)
                .then(|| format!("data:image/{mime};base64,{}", encode_base64(&bytes))),
            truncated,
            text: None,
        };
    }
    let truncated = bytes.len() > TEXT_LIMIT;
    let text = if bytes.contains(&0) {
        None
    } else {
        let prefix = &bytes[..bytes.len().min(TEXT_LIMIT)];
        match std::str::from_utf8(prefix) {
            Ok(text) => Some(text.into()),
            Err(error) if truncated && error.error_len().is_none() => {
                std::str::from_utf8(&prefix[..error.valid_up_to()])
                    .ok()
                    .map(Into::into)
            }
            Err(_) => None,
        }
    };
    Preview {
        text,
        image: None,
        truncated,
    }
}

pub fn preview(name: &str, path: &str) -> Result<Preview, String> {
    let bytes = ssh::preview(&host(name, path)?, path, IMAGE_LIMIT + 1)?;
    Ok(content(bytes, path))
}

pub fn save(name: &str, path: &str, original: &str, text: &str) -> Result<(), String> {
    if [original, text]
        .iter()
        .any(|value| value.len() > TEXT_LIMIT || value.contains('\0'))
    {
        return Err("Only UTF-8 text files up to 1 MiB can be saved.".into());
    }
    let host = host(name, path)?;
    let mut input = tempfile::tempfile().map_err(|e| e.to_string())?;
    input
        .write_all(original.as_bytes())
        .and_then(|_| input.write_all(text.as_bytes()))
        .and_then(|_| input.rewind())
        .map_err(|e| e.to_string())?;
    ssh::save(&host, path, original.len(), text.len(), input)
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
        use tauri::DragDropEvent;
        let (position, id) = match event {
            DragDropEvent::Drop { paths, position } => {
                let id = uuid::Uuid::new_v4().to_string();
                if let Ok(mut pending) = app.state::<Self>().0.lock() {
                    *pending = Some((id.clone(), paths.clone()));
                }
                (Some(position), Some(id))
            }
            DragDropEvent::Enter { position, .. } | DragDropEvent::Over { position } => {
                (Some(position), None)
            }
            DragDropEvent::Leave => (None, None),
            _ => return,
        };
        let _ = app.emit_to("main", "desktop-drop", (position, id));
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

pub fn create(name: &str, path: &str, entry_name: &str, directory: bool) -> Result<String, String> {
    validate_entry_name(entry_name)?;
    let host = host(name, path)?;
    if directory {
        ssh::create_folder(&host, path, entry_name)
    } else {
        ssh::create_file(&host, path, entry_name)
    }
}

pub fn rename(name: &str, path: &str, new_name: &str) -> Result<String, String> {
    validate_target_path(path)?;
    validate_entry_name(new_name)?;
    if path.rsplit('/').next() == Some(new_name) {
        return Err("Enter a different name.".into());
    }
    let host = host(name, path)?;
    ssh::rename(&host, path, new_name)
}

pub fn delete(name: &str, path: &str) -> Result<(), String> {
    validate_target_path(path)?;
    let host = host(name, path)?;
    ssh::delete(&host, path)
}

fn parse_properties(bytes: &[u8], path: &str) -> Result<FileProperties, String> {
    let raw = std::str::from_utf8(bytes).map_err(|_| "Properties contain invalid UTF-8.")?;
    let mut fields = raw
        .strip_suffix('\0')
        .ok_or("Incomplete properties response.")?
        .split('\0');
    let kind = fields.next().ok_or("Missing file type.")?.trim();
    let size = fields
        .next()
        .ok_or("Missing file size.")?
        .trim()
        .parse::<u64>()
        .map_err(|_| "Invalid file size.")?;
    let mode = fields.next().ok_or("Missing mode.")?.trim();
    let permissions = fields.next().ok_or("Missing permissions.")?.trim();
    let owner = fields.next().ok_or("Missing owner.")?.trim();
    let group = fields.next().ok_or("Missing group.")?.trim();
    let modified = fields.next().and_then(|v| v.trim().parse::<i64>().ok());
    let created = fields
        .next()
        .and_then(|v| v.trim().parse::<i64>().ok())
        .filter(|&v| v != 0);
    let item_count = fields.next().and_then(|v| v.trim().parse::<u64>().ok());
    let directory = kind.eq_ignore_ascii_case("directory");
    let display_name = if path == "/" {
        "/".into()
    } else {
        path.rsplit('/').next().unwrap_or(path).into()
    };
    Ok(FileProperties {
        name: display_name,
        path: path.into(),
        directory,
        kind: kind.into(),
        size,
        permissions: permissions.into(),
        mode: mode.into(),
        owner: owner.into(),
        group: group.into(),
        modified,
        created,
        item_count: directory.then_some(item_count).flatten(),
        image: None,
    })
}

pub fn properties(name: &str, path: &str) -> Result<FileProperties, String> {
    let host = host(name, path)?;
    let mut props = parse_properties(&ssh::properties(&host, path)?, path)?;
    if !props.directory
        && props.size > 0
        && super::metadata::is_image_path(path)
        && let Ok(header) = ssh::preview(&host, path, 262_144)
    {
        props.image = super::metadata::inspect_image(&header, path);
    }
    Ok(props)
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn encodes_standard_base64_and_types_previews() {
        for (input, expected) in [
            (b"".as_slice(), ""),
            (b"f", "Zg=="),
            (b"fo", "Zm8="),
            (b"foo", "Zm9v"),
            (b"foob", "Zm9vYg=="),
            (b"foobar", "Zm9vYmFy"),
        ] {
            assert_eq!(encode_base64(input), expected);
        }
        assert_eq!(
            content(b"\x89PNG\r\n\x1a\n".to_vec(), "no-extension")
                .image
                .unwrap(),
            "data:image/png;base64,iVBORw0KGgo="
        );
        assert!(content(vec![0xff, 0xff], "file.txt").text.is_none());
        assert!(content(vec![b'x'; TEXT_LIMIT + 1], "a").truncated);
        assert_eq!(content(b"hi\r\n".to_vec(), "notes").text.unwrap(), "hi\r\n");
        assert_eq!(
            content(b"BMW owners manual\nhello".to_vec(), "notes.txt")
                .text
                .unwrap(),
            "BMW owners manual\nhello"
        );
    }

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

    #[test]
    fn validates_entry_names_and_target_paths() {
        for ok in ["README.md", ".env", "my folder", "a'b", "-flag"] {
            assert!(validate_entry_name(ok).is_ok(), "{ok}");
        }
        for bad in [
            "",
            ".",
            "..",
            "a/b",
            "a\0b",
            "a\nb",
            "a\tb",
            &"x".repeat(256),
        ] {
            assert!(validate_entry_name(bad).is_err(), "{bad:?}");
        }
        assert!(validate_target_path("/home/agent/file.txt").is_ok());
        assert!(validate_target_path("/file").is_ok());
        for bad in [
            "",
            "/",
            "/home/",
            "relative/path",
            "/home//file",
            "/home/../file",
            "/home/./file",
            "/home/file\0",
        ] {
            assert!(validate_target_path(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn truncated_multibyte_utf8_drops_incomplete_trailing_sequence() {
        let mut bytes = vec![b'a'; TEXT_LIMIT - 1];
        bytes.extend_from_slice("é".as_bytes());
        let preview = content(bytes, "note.txt");
        assert!(preview.truncated);
        let text = preview.text.unwrap();
        assert_eq!(text.len(), TEXT_LIMIT - 1);
        assert!(!text.contains('\u{FFFD}'));
    }

    #[test]
    fn parses_properties_timestamps_and_stat_types() {
        let file = parse_properties(
            b"regular file\x002048\x00644\x00-rw-r--r--\x00agent\x00agent\x001700000000\x000\x00\x00",
            "/home/agent/photo.jpg",
        )
        .unwrap();
        assert_eq!(
            (
                file.name.as_str(),
                file.directory,
                file.size,
                file.mode.as_str()
            ),
            ("photo.jpg", false, 2048, "644")
        );
        assert_eq!(
            (file.modified, file.created, file.item_count),
            (Some(1_700_000_000), None, None)
        );

        let dir = parse_properties(
            b"directory\x004096\x00755\x00drwxr-xr-x\x00root\x00root\x001700000001\x001699999999\x007\x00",
            "/home/agent/src",
        )
        .unwrap();
        assert_eq!(
            (dir.directory, dir.item_count, dir.created),
            (true, Some(7), Some(1_699_999_999))
        );

        for (mtime, expected) in [("-1", Some(-1)), ("0", Some(0))] {
            let raw = format!(
                "regular file\x005\x00644\x00-rw-r--r--\x00agent\x00agent\x00{mtime}\x000\x00\x00"
            );
            let props = parse_properties(raw.as_bytes(), "/home/agent/old").unwrap();
            assert_eq!((props.modified, props.created), (expected, None));
        }

        for (kind, directory) in [
            ("regular file", false),
            ("regular empty file", false),
            ("directory", true),
            ("fifo", false),
            ("socket", false),
        ] {
            let raw = format!(
                "{kind}\x000\x00755\x00-rwxr-xr-x\x00root\x00root\x001700000000\x000\x000\x00"
            );
            let props = parse_properties(raw.as_bytes(), "/sandbox/item").unwrap();
            assert_eq!((props.kind.as_str(), props.directory), (kind, directory));
        }
    }
}
