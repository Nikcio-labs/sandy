mod files;
mod sessions;

pub use files::{
    Directory, DroppedFiles, Preview, create, delete, directory, download, preview, rename, save,
    upload,
};
pub use sessions::{Attachment, Control, Sessions};

use crate::sbx;
use sandy_external::sbx::commands;
use serde::Deserialize;
use std::num::NonZeroU16;
use std::sync::{Arc, Mutex, OnceLock, Weak};

pub fn open_vscode(name: &str) -> Result<(), String> {
    running(name)?;
    let workspace = sbx::run_capture_read(&commands::workspace_directory(name).arg_refs())?;
    sandy_external::vscode::open_remote(&sbx::connection_info(name)?.host, &workspace)
}

fn running(name: &str) -> Result<sbx::SandboxInfo, String> {
    sbx::validate_sandbox_name(name)?;
    // Explorer and Chat start together. Share only overlapping reads: a stale positive could let SSH resume a stopped sandbox.
    type Listing = OnceLock<Result<Vec<sbx::SandboxInfo>, String>>;
    static ACTIVE: Mutex<Weak<Listing>> = Mutex::new(Weak::new());
    let listing = {
        let mut active = ACTIVE.lock().map_err(|_| "Sandbox list unavailable.")?;
        active.upgrade().unwrap_or_else(|| {
            let listing = Arc::new(Listing::new());
            *active = Arc::downgrade(&listing);
            listing
        })
    };
    listing
        .get_or_init(sbx::list_sandboxes)
        .as_ref()
        .map_err(Clone::clone)?
        .iter()
        .find(|row| {
            row.name == name
                && row
                    .state
                    .trim_start_matches(['•', '○'])
                    .trim()
                    .eq_ignore_ascii_case("running")
        })
        .cloned()
        .ok_or_else(|| format!("Start {name} on the dashboard before connecting."))
}

#[derive(Deserialize)]
pub struct Binding {
    host: NonZeroU16,
    remote: NonZeroU16,
    publish: bool,
}

pub fn ports(name: &str, binding: Option<Binding>) -> Result<String, String> {
    running(name)?;
    if let Some(binding) = binding {
        let command = commands::port_binding(
            name,
            binding.host.get(),
            binding.remote.get(),
            binding.publish,
        );
        sbx::run_capture_read(&command.arg_refs())
    } else {
        sbx::run_capture_read(&commands::published_ports(name).arg_refs())
    }
}
