mod files;
mod metadata;
mod preview_server;
mod sessions;

pub use files::{
    Directory, DroppedFiles, FileProperties, Preview, create, delete, directory, download, preview,
    properties, rename, save, upload,
};
pub use preview_server::{HtmlPreviewHandle, HtmlPreviews};
pub use sessions::{Attachment, Control, Sessions};

use crate::sbx;
use sandy_external::sbx::{commands, wire};
use serde::{Deserialize, Serialize};
use std::net::IpAddr;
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
    host_ip: Option<String>,
    host: Option<NonZeroU16>,
    remote: NonZeroU16,
    protocol: Option<String>,
    publish: bool,
}

#[derive(Serialize)]
pub struct PublishedPort {
    host_ip: Option<String>,
    host_port: Option<u16>,
    sandbox_port: u16,
    protocol: String,
    active: bool,
    state: Option<String>,
}

const VALID_PROTOCOLS: &[&str] = &["tcp", "tcp4", "tcp6", "udp", "udp4", "udp6"];

fn validate_host_ip(value: Option<&str>) -> Result<Option<String>, String> {
    let Some(raw) = value.map(str::trim).filter(|ip| !ip.is_empty()) else {
        return Ok(None);
    };
    let unbracketed = raw
        .strip_prefix('[')
        .and_then(|inner| inner.strip_suffix(']'))
        .unwrap_or(raw);
    let ip = unbracketed
        .parse::<IpAddr>()
        .map_err(|_| "Enter a valid host IP address.".to_owned())?;
    Ok(Some(ip.to_string()))
}

fn validate_protocol(value: Option<&str>) -> Result<Option<&str>, String> {
    let Some(raw) = value.map(str::trim).filter(|p| !p.is_empty()) else {
        return Ok(None);
    };
    VALID_PROTOCOLS
        .iter()
        .copied()
        .find(|allowed| allowed.eq_ignore_ascii_case(raw))
        .map(Some)
        .ok_or_else(|| "Unsupported port protocol.".into())
}

pub fn ports(name: &str, binding: Option<Binding>) -> Result<Vec<PublishedPort>, String> {
    running(name)?;
    if let Some(binding) = binding {
        let host_ip = validate_host_ip(binding.host_ip.as_deref())?;
        let protocol = validate_protocol(binding.protocol.as_deref())?;
        let command = if binding.publish {
            commands::port_binding(
                name,
                host_ip.as_deref(),
                Some(binding.host.unwrap_or(binding.remote).get()),
                binding.remote.get(),
                protocol,
                true,
            )
        } else {
            commands::port_binding(
                name,
                host_ip.as_deref(),
                binding.host.map(NonZeroU16::get),
                binding.remote.get(),
                protocol,
                false,
            )
        };
        sbx::run_capture_read(&command.arg_refs())?;
    }
    let raw = sbx::run_capture_read(&commands::published_ports(name).arg_refs())?;
    Ok(wire::parse_published_ports(&raw)?
        .into_iter()
        .map(|entry| PublishedPort {
            host_ip: entry.host_ip,
            host_port: entry.host_port,
            sandbox_port: entry.sandbox_port,
            protocol: entry.protocol.unwrap_or_else(|| "tcp".into()),
            active: entry.active.unwrap_or(true),
            state: entry.state,
        })
        .collect())
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn validates_and_canonicalizes_host_ip() {
        assert_eq!(validate_host_ip(None).unwrap(), None);
        assert_eq!(validate_host_ip(Some("  ")).unwrap(), None);
        assert_eq!(
            validate_host_ip(Some(" 127.0.0.1 ")).unwrap().as_deref(),
            Some("127.0.0.1")
        );
        assert_eq!(
            validate_host_ip(Some("::1")).unwrap().as_deref(),
            Some("::1")
        );
        assert_eq!(
            validate_host_ip(Some("[::1]")).unwrap().as_deref(),
            Some("::1")
        );
        assert_eq!(
            validate_host_ip(Some("[0:0:0:0:0:0:0:1]"))
                .unwrap()
                .as_deref(),
            Some("::1")
        );
        for invalid in [
            "localhost",
            "[::1",
            "::1]",
            "127.0.0.1:8080",
            "[::1]:8080",
            "[]",
        ] {
            assert!(validate_host_ip(Some(invalid)).is_err(), "{invalid}");
        }
        let host_ip = validate_host_ip(Some("[::1]")).unwrap();
        assert_eq!(
            commands::port_binding(
                "box",
                host_ip.as_deref(),
                Some(3000),
                8080,
                Some("tcp6"),
                false,
            )
            .arg_refs(),
            ["port", "unpublish", "box", "[::1]:3000:8080/tcp6"]
        );
    }
}
