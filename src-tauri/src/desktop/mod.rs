mod files;
mod sessions;

pub use files::{Directory, DroppedFiles, Preview, directory, download, preview, upload};
pub use sessions::{Control, Sessions};

use crate::sbx;
use sandy_external::sbx::commands;
use serde::Deserialize;
use std::num::NonZeroU16;

fn running(name: &str) -> Result<sbx::SandboxInfo, String> {
    sbx::validate_sandbox_name(name)?;
    sbx::list_sandboxes()?
        .into_iter()
        .find(|row| {
            row.name == name
                && row
                    .state
                    .trim_start_matches(['•', '○'])
                    .trim()
                    .eq_ignore_ascii_case("running")
        })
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
