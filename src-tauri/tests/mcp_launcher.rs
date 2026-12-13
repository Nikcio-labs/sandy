#![cfg(unix)]
#![allow(clippy::unwrap_used, clippy::disallowed_methods)]

use sandy_external::launcher;
use std::io::Write;
use std::process::{Command, Stdio};

#[test]
#[ignore = "requires an unlocked disposable desktop credential store"]
fn launcher_preserves_stdio_and_fails_closed_after_removal() {
    let id = uuid::Uuid::new_v4().to_string();
    let payload = serde_json::json!({
        "command": "/bin/sh",
        "args": ["-c", "read -r line; printf '%s:%s:%s' \"$line\" \"$TOKEN\" \"$1\"", "server", "$(false)"],
        "env": [["TOKEN", "literal ' $HOME; &\nsecond line"]],
        "dir": null,
    });
    launcher::store(&id, &payload.to_string()).unwrap();
    let mut launch = Command::new("/bin/sh");
    launch.args([
        "-c",
        include_str!("../src/mcp/wrapper.sh").trim(),
        "sandy-mcp",
        env!("CARGO_BIN_EXE_sandy"),
        &id,
    ]);
    let mut child = launch
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    child.stdin.take().unwrap().write_all(b"request\n").unwrap();
    let output = child.wait_with_output().unwrap();
    launcher::delete(&id).unwrap();
    assert!(output.status.success());
    assert!(output.stderr.is_empty());
    assert_eq!(
        output.stdout,
        b"request:literal ' $HOME; &\nsecond line:$(false)"
    );
    let missing = launch.output().unwrap();
    assert!(!missing.status.success());
    assert!(missing.stdout.is_empty());
    let diagnostic = String::from_utf8(missing.stderr).unwrap();
    assert!(diagnostic.contains("credential store"));
    assert!(!diagnostic.contains("literal"));
}
