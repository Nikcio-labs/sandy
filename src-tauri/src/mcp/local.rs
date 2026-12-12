use std::{
    fs,
    path::{Path, PathBuf},
};

use sandy_external::launcher;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::Input;

#[derive(Serialize, Deserialize)]
struct Launch {
    command: String,
    args: Vec<String>,
    dir: Option<String>,
    env: Vec<(String, String)>,
}

pub(super) fn launch() -> Result<i32, String> {
    let id = std::env::args_os()
        .nth(2)
        .and_then(|value| value.to_str().and_then(|s| Uuid::parse_str(s).ok()))
        .ok_or("Missing launcher ID")?;
    // Keep the command and its environment in one credential. Editing a
    // registration or wrapper must never redirect secrets to another program.
    let launch: Launch = serde_json::from_str(&launcher::read(&id.to_string())?)
        .map_err(|_| "Invalid launcher credential")?;
    launcher::run(
        &launch.command,
        &launch.args,
        launch.dir.as_deref(),
        &launch.env,
    )
}

fn record(root: &Path, name: &str) -> PathBuf {
    // Host filesystems can be case-insensitive and reserve device names.
    let key: String = name.bytes().map(|b| format!("{b:02x}")).collect();
    root.join("mcp").join(format!("{key}.json"))
}

pub(super) fn cleanup(root: &Path, name: &str) -> Result<(), String> {
    let path = record(root, name);
    let contents = match fs::read(&path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        result => result.map_err(|_| "Cannot read the MCP launcher record.")?,
    };
    let Some(id) = serde_json::from_slice::<String>(&contents)
        .ok()
        .and_then(|value| Uuid::parse_str(&value).ok())
    else {
        // Preserve the damaged record for manual keyring recovery, without
        // permanently blocking this name or guessing which credential to erase.
        fs::rename(
            &path,
            path.with_file_name(format!("{}.invalid", Uuid::new_v4())),
        )
        .map_err(|_| "Cannot move the damaged MCP launcher record.")?;
        return Err("A damaged launcher record was set aside. Check the OS credential store for leftover Sandy credentials, then retry.".into());
    };
    launcher::delete(&id.to_string())?;
    fs::remove_file(path).map_err(|_| "Cannot remove the MCP launcher record.".into())
}

fn wrapper(executable: &str, id: &str) -> (String, Vec<String>) {
    if cfg!(windows) {
        // Avoid cmd.exe expansion and PowerShell execution policy on Windows.
        (executable.into(), vec!["--sandy-mcp".into(), id.into()])
    } else {
        // Keep the gateway's pipes intact. The script is a single fixed
        // argument; neither the executable path nor the ID is shell source.
        (
            "/bin/sh".into(),
            vec![
                "-c".into(),
                include_str!("wrapper.sh").trim().into(),
                "sandy-mcp".into(),
                executable.into(),
                id.into(),
            ],
        )
    }
}

fn launcher_path() -> Result<PathBuf, String> {
    let executable = std::env::current_exe().map_err(|_| "Cannot locate Sandy.")?;
    #[cfg(target_os = "macos")]
    if executable
        .components()
        .any(|part| part.as_os_str() == "AppTranslocation")
    {
        return Err(
            "Move Sandy to Applications and reopen it before saving a local server.".into(),
        );
    }
    // AppImage mounts disappear on exit. Register the persistent image rather
    // than a path that stops working as soon as the user closes Sandy.
    #[cfg(target_os = "linux")]
    if let (Some(mount), Some(image)) = (std::env::var_os("APPDIR"), std::env::var_os("APPIMAGE"))
        && Path::new(&mount).is_absolute()
        && executable.starts_with(mount)
        && Path::new(&image).is_absolute()
    {
        return Ok(image.into());
    }
    Ok(executable)
}

pub(super) fn register(
    root: &Path,
    input: Input,
    add: impl FnOnce(&str, &[String], Option<&str>) -> Result<(), String>,
) -> Result<(), String> {
    let dir = (!input.dir.is_empty()).then_some(input.dir);
    if input.env.is_empty() {
        return add(&input.command, &input.args, dir.as_deref());
    }
    let executable = launcher_path()?;
    let id = Uuid::new_v4().to_string();
    let (command, args) = wrapper(executable.to_str().ok_or("Invalid Sandy path.")?, &id);
    let payload = serde_json::to_string(&Launch {
        command: input.command,
        args: input.args,
        dir,
        env: input
            .env
            .into_iter()
            .map(|entry| (entry.key, entry.value))
            .collect(),
    })
    .map_err(|_| "Cannot encode launcher credential.")?;
    crate::storage::write_json(&record(root, &input.name), &id)?;
    if let Err(error) = launcher::store(&id, &payload) {
        let _ = fs::remove_file(record(root, &input.name));
        return Err(error);
    }
    if let Err(error) = add(&command, &args, None) {
        cleanup(root, &input.name).map_err(|_| "Registration failed and the launcher credential could not be cleared. Unlock your credential store and retry.")?;
        return Err(error);
    }
    Ok(())
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn damaged_mapping_does_not_permanently_block_reuse() {
        let root = std::env::temp_dir().join(Uuid::new_v4().to_string());
        let name = "x".repeat(super::super::MAX_NAME);
        crate::storage::write_json(&record(&root, &name), &"invalid").unwrap();
        assert!(cleanup(&root, &name).is_err());
        cleanup(&root, &name).unwrap();
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    #[ignore = "requires an unlocked disposable desktop credential store"]
    fn failed_add_rolls_back_without_exposing_environment() {
        let root = std::env::temp_dir().join(Uuid::new_v4().to_string());
        let input = super::super::tests::input();
        let path = record(&root, &input.name);
        let mut id = String::new();
        let result = register(&root, input, |command, args, dir| {
            assert!(!command.contains("private"));
            assert!(!args.iter().any(|arg| arg.contains("private")));
            assert!(dir.is_none());
            id = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
            assert!(Uuid::parse_str(&id).is_ok());
            assert!(launcher::read(&id).unwrap().contains("private"));
            Err("rejected".into())
        });
        assert_eq!(result, Err("rejected".into()));
        assert!(!path.exists());
        assert!(launcher::read(&id).is_err());
        fs::remove_dir_all(root).unwrap();
    }
}
