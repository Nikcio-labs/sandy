//! Sandy-owned preferences: small app decisions that are not `sbx` sandbox
//! settings. Stored in preferences.json next to providers.json in the app
//! data directory.

use std::path::Path;

use serde::{Deserialize, Serialize};
use tauri_plugin_log::log;

const FILE: &str = "preferences.json";

#[derive(Clone, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(default)]
pub struct Preferences {
    /// The one-time clipboard image-paste tip was dismissed in the main window.
    pub clipboard_tip_dismissed: bool,
}

pub fn load(root: &Path) -> Preferences {
    let path = root.join(FILE);
    match std::fs::read_to_string(&path) {
        Ok(text) => match serde_json::from_str(&text) {
            Ok(preferences) => preferences,
            Err(error) => {
                // A corrupt file must not break the window that reads it; the
                // next save rewrites it from the defaults.
                log::warn!("ignoring unreadable {}: {error}", path.display());
                Preferences::default()
            }
        },
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Preferences::default(),
        Err(error) => {
            log::warn!("cannot read {}: {error}", path.display());
            Preferences::default()
        }
    }
}

pub fn dismiss_clipboard_tip(root: &Path) -> Result<Preferences, String> {
    // The store is read-modify-written; every current writer sets the same
    // boolean, so concurrent dismissals cannot lose unrelated state. Add a
    // single writer or a lock before introducing fields updated independently.
    let mut preferences = load(root);
    preferences.clipboard_tip_dismissed = true;
    crate::storage::write_json(&root.join(FILE), &preferences)?;
    Ok(preferences)
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::*;
    use crate::storage::unique_id;

    /// A per-test path that removes whatever it created when the test ends.
    struct TempPath(std::path::PathBuf);

    impl TempPath {
        fn new() -> Self {
            Self(std::env::temp_dir().join(format!("sandy-preferences-{}", unique_id())))
        }
    }

    impl Drop for TempPath {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
            let _ = std::fs::remove_file(&self.0);
        }
    }

    fn root() -> TempPath {
        let root = TempPath::new();
        std::fs::create_dir_all(&root.0).unwrap();
        root
    }

    #[test]
    fn missing_file_reports_default_preferences() {
        assert_eq!(load(&root().0), Preferences::default());
    }

    #[test]
    fn dismissing_the_clipboard_tip_persists() {
        let root = root();

        let saved = dismiss_clipboard_tip(&root.0).unwrap();

        assert!(saved.clipboard_tip_dismissed);
        assert!(load(&root.0).clipboard_tip_dismissed);
    }

    #[test]
    fn dismissal_writes_the_ipc_key_the_frontend_reads() {
        let root = root();
        dismiss_clipboard_tip(&root.0).unwrap();

        let text = std::fs::read_to_string(root.0.join(FILE)).unwrap();
        let saved: serde_json::Value = serde_json::from_str(&text).unwrap();

        assert_eq!(
            saved,
            serde_json::json!({ "clipboard_tip_dismissed": true })
        );
    }

    #[test]
    fn a_corrupt_file_falls_back_to_defaults_and_is_repaired() {
        let root = root();
        std::fs::write(root.0.join(FILE), "not json").unwrap();

        assert_eq!(load(&root.0), Preferences::default());

        dismiss_clipboard_tip(&root.0).unwrap();
        assert!(load(&root.0).clipboard_tip_dismissed);
    }

    #[cfg(unix)]
    #[test]
    fn preferences_are_owner_only() {
        use std::os::unix::fs::PermissionsExt;

        let root = root();
        dismiss_clipboard_tip(&root.0).unwrap();
        let mode = std::fs::metadata(root.0.join(FILE))
            .unwrap()
            .permissions()
            .mode()
            & 0o777;

        assert_eq!(mode, 0o600);
    }

    #[test]
    fn an_unreadable_file_falls_back_to_defaults() {
        let root = root();
        std::fs::create_dir_all(root.0.join(FILE)).unwrap();

        assert_eq!(load(&root.0), Preferences::default());
    }

    #[test]
    fn a_failed_write_is_reported() {
        let path = TempPath::new();
        std::fs::write(&path.0, "not a directory").unwrap();

        assert!(dismiss_clipboard_tip(&path.0).is_err());
    }
}
