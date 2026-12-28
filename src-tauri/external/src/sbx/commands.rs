//! Argument lists for the `sbx` subcommands Sandy invokes.
//!
//! Constructors only describe the CLI surface; they do not validate operands, decide when to run, or execute. Those are application concerns.

/// One `sbx` invocation, kept as owned strings so callers can build it from runtime values and hand it to [`crate::sbx::cli`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CommandLine {
    args: Vec<String>,
}

impl CommandLine {
    fn new(args: impl IntoIterator<Item = impl Into<String>>) -> Self {
        Self {
            args: args.into_iter().map(Into::into).collect(),
        }
    }

    /// Borrow the arguments as the `&[&str]` shape the CLI runner accepts.
    pub fn arg_refs(&self) -> Vec<&str> {
        self.args.iter().map(String::as_str).collect()
    }
}

pub fn list_sandboxes() -> CommandLine {
    CommandLine::new(["ls", "--json"])
}

pub fn sandbox_start(name: &str) -> CommandLine {
    CommandLine::new(["run", "--detach", "--name", name])
}

pub fn attach_agent(name: &str) -> CommandLine {
    CommandLine::new(["run", "--name", name])
}

/// `ls` describes host mounts. Only the guest knows its workspace after path translation, cloning or a mountless launch.
pub fn workspace_directory(name: &str) -> CommandLine {
    CommandLine::new(["exec", "--no-progress", name, "pwd"])
}

pub fn published_ports(name: &str) -> CommandLine {
    CommandLine::new(["port", "ls", name, "--json"])
}

pub fn port_spec(
    host_ip: Option<&str>,
    host: Option<u16>,
    remote: u16,
    protocol: Option<&str>,
) -> String {
    let mut spec = String::new();
    if let Some(port) = host {
        if let Some(ip) = host_ip
            && !ip.is_empty()
        {
            if ip.contains(':') && !ip.starts_with('[') {
                spec.push('[');
                spec.push_str(ip);
                spec.push(']');
            } else {
                spec.push_str(ip);
            }
            spec.push(':');
        }
        spec.push_str(&port.to_string());
        spec.push(':');
    }
    spec.push_str(&remote.to_string());
    if let Some(proto) = protocol
        && !proto.is_empty()
    {
        spec.push('/');
        spec.push_str(proto);
    }
    spec
}

pub fn port_binding(
    name: &str,
    host_ip: Option<&str>,
    host: Option<u16>,
    remote: u16,
    protocol: Option<&str>,
    publish: bool,
) -> CommandLine {
    let action = if publish { "publish" } else { "unpublish" };
    CommandLine::new([
        "port",
        action,
        name,
        &port_spec(host_ip, host, remote, protocol),
    ])
}

pub fn sandbox_stop(name: &str) -> CommandLine {
    CommandLine::new(["stop", name])
}

pub fn sandbox_remove(name: &str) -> CommandLine {
    CommandLine::new(["rm", "--force", name])
}

pub fn create_environment(name: &str, path: &str) -> CommandLine {
    create_environment_files(name, &[path])
}

/// Pass one or more environment files to `sbx env create`. Multiple paths deep-merge in order so an overlay file can override fields like `workspace` while every relative path in the base file still resolves against its own directory.
pub fn create_environment_files(name: &str, paths: &[&str]) -> CommandLine {
    let mut args = vec!["env", "create", "--force", "--name", name];
    args.extend(paths);
    CommandLine::new(args)
}

pub fn setup_ssh() -> CommandLine {
    CommandLine::new(["setup", "ssh"])
}

pub fn login() -> CommandLine {
    CommandLine::new(["login"])
}

pub fn daemon_status() -> CommandLine {
    CommandLine::new(["daemon", "status", "--format", "json"])
}

pub fn daemon_start() -> CommandLine {
    CommandLine::new(["daemon", "start", "--detach"])
}

pub fn daemon_restart() -> CommandLine {
    CommandLine::new(["daemon", "restart"])
}

pub fn diagnose() -> CommandLine {
    CommandLine::new(["diagnose", "--format", "json"])
}

pub fn settings_list() -> CommandLine {
    CommandLine::new(["settings", "ls", "--json"])
}

pub fn settings_get(key: &str) -> CommandLine {
    CommandLine::new(["settings", "get", key, "--json"])
}

pub fn settings_set(key: &str, value: &str) -> CommandLine {
    CommandLine::new(["settings", "set", key, value])
}

pub fn settings_unset(key: &str) -> CommandLine {
    CommandLine::new(["settings", "unset", key])
}

pub fn secret_list() -> CommandLine {
    CommandLine::new(["secret", "ls", "--json"])
}

pub fn mcp_list() -> CommandLine {
    CommandLine::new(["mcp", "ls", "--json"])
}

pub fn mcp_inspect(name: &str) -> CommandLine {
    CommandLine::new(["mcp", "inspect", name, "--json"])
}

#[derive(Default)]
pub struct McpRemote<'a> {
    pub skip_auth: bool,
    pub client_id: &'a str,
    pub metadata: &'a str,
    pub resource: &'a str,
    pub callback_port: Option<u16>,
    pub scopes: &'a [String],
    pub no_scope: bool,
    pub identity_headers: bool,
    pub disable_http2: bool,
    pub header_names: Vec<&'a str>,
}

pub fn mcp_header_key(header: &str) -> String {
    format!("header-{}", header.to_ascii_lowercase())
}

/// A pre-existing MCP secret may belong to another client. Piped stdin cannot confirm replacement, so omit the force flag used by explicit secret edits.
pub fn mcp_secret_create(name: &str, key: &str) -> CommandLine {
    CommandLine::new(["secret", "set", &format!("mcp:{name}:{key}")])
}

pub fn mcp_secret_remove(name: &str, key: &str) -> CommandLine {
    secret_remove(&format!("mcp:{name}:{key}"), None)
}

pub fn mcp_add_url(name: &str, url: &str, remote: Option<&McpRemote<'_>>) -> CommandLine {
    let mut command = CommandLine::new(["mcp", "add", name, "--url", url]);
    let args = &mut command.args;
    let Some(options) = remote else {
        args.push("--local".into());
        return command;
    };
    for (enabled, flag) in [
        (options.skip_auth, "--skip-auth"),
        (options.no_scope, "--no-scope"),
        (options.identity_headers, "--sandbox-identity-headers"),
        (options.disable_http2, "--disable-http2"),
    ] {
        if enabled {
            args.push(flag.into());
        }
    }
    for (flag, value) in [
        ("--client-id", options.client_id),
        ("--oauth-authorization-server", options.metadata),
        ("--resource", options.resource),
    ] {
        if !value.is_empty() {
            args.extend([flag.into(), value.into()]);
        }
    }
    if let Some(port) = options.callback_port {
        args.extend(["--callback-port".into(), port.to_string()]);
    }
    for scope in options.scopes {
        args.extend(["--scope".into(), csv_args(std::slice::from_ref(scope))]);
    }
    for header in &options.header_names {
        let key = mcp_header_key(header);
        args.extend(["--header".into(), format!("{header}: ${{{key}}}")]);
    }
    command
}

/// Register a local stdio command. `--args` takes one CSV-encoded value even when the command has several arguments; passing them as separate argv elements would make pflag treat all but the first as top-level flags.
pub fn mcp_add_command(
    name: &str,
    command: &str,
    args: &[String],
    dir: Option<&str>,
) -> CommandLine {
    let mut command_line = vec!["mcp", "add", name, "--command", command];
    let encoded;
    if !args.is_empty() {
        encoded = csv_args(args);
        command_line.push("--args");
        command_line.push(&encoded);
    }
    if let Some(dir) = dir {
        command_line.extend(["--dir", dir]);
    }
    CommandLine::new(command_line)
}

pub fn mcp_remove(name: &str) -> CommandLine {
    CommandLine::new(["mcp", "rm", "--force", name])
}

pub fn mcp_auth(name: &str) -> CommandLine {
    CommandLine::new(["mcp", "auth", name])
}

pub fn mcp_load(name: &str, sandbox: &str) -> CommandLine {
    CommandLine::new(["mcp", "load", name, "--sandbox", sandbox])
}

pub fn mcp_unload(name: &str, sandbox: &str) -> CommandLine {
    CommandLine::new(["mcp", "unload", name, "--sandbox", sandbox])
}

pub fn sandbox_inspect(name: &str) -> CommandLine {
    CommandLine::new(["inspect", name, "--json"])
}

/// Encode argv for `--args`, whose pflag `strings` value is parsed as one CSV record. Quotes, commas, and line breaks inside an argument would otherwise split it into several arguments, and an empty CSV record is read as zero arguments rather than one empty argument.
fn csv_args(args: &[String]) -> String {
    let mut encoded = String::new();
    for (index, arg) in args.iter().enumerate() {
        if index > 0 {
            encoded.push(',');
        }
        let quote = arg.contains([',', '"', '\n', '\r'])
            || arg.starts_with(' ')
            || arg.starts_with('\t')
            || arg == "\\."
            || (args.len() == 1 && arg.is_empty());
        if !quote {
            encoded.push_str(arg);
            continue;
        }
        encoded.push('"');
        for character in arg.chars() {
            if character == '"' {
                encoded.push('"');
            }
            encoded.push(character);
        }
        encoded.push('"');
    }
    encoded
}

pub fn secret_set(name: &str, sandbox: Option<&str>) -> CommandLine {
    secret_mutation("set", name, sandbox)
}

pub fn secret_remove(name: &str, sandbox: Option<&str>) -> CommandLine {
    secret_mutation("rm", name, sandbox)
}

fn secret_mutation(action: &str, name: &str, sandbox: Option<&str>) -> CommandLine {
    // The confirmation prompt reads a terminal, not the piped stdin used for values.
    let mut args = vec!["secret", action, name, "-f"];
    if let Some(sandbox) = sandbox {
        args.extend(["--sandbox", sandbox]);
    }
    CommandLine::new(args)
}

/// `sbx exec -it <sandbox> <program>`: resumes a stopped sandbox and needs no SSH setup.
pub fn interactive_exec(name: &str, program: &str) -> CommandLine {
    CommandLine::new(["exec", "-it", name, program])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(command: CommandLine) -> Vec<String> {
        command.args
    }

    #[test]
    fn static_commands_match_the_cli_surface() {
        assert_eq!(args(list_sandboxes()), ["ls", "--json"]);
        assert_eq!(args(setup_ssh()), ["setup", "ssh"]);
        assert_eq!(args(login()), ["login"]);
        assert_eq!(
            args(daemon_status()),
            ["daemon", "status", "--format", "json"]
        );
        assert_eq!(args(daemon_start()), ["daemon", "start", "--detach"]);
        assert_eq!(args(daemon_restart()), ["daemon", "restart"]);
        assert_eq!(args(diagnose()), ["diagnose", "--format", "json"]);
        assert_eq!(args(settings_list()), ["settings", "ls", "--json"]);
        assert_eq!(args(secret_list()), ["secret", "ls", "--json"]);
        assert_eq!(args(mcp_list()), ["mcp", "ls", "--json"]);
        assert_eq!(
            args(published_ports("box")),
            ["port", "ls", "box", "--json"]
        );
    }

    #[test]
    fn port_specs_cover_ipv4_ipv6_and_ephemeral_mappings() {
        assert_eq!(
            args(port_binding(
                "box",
                Some("127.0.0.1"),
                Some(3000),
                8080,
                Some("tcp4"),
                true
            )),
            ["port", "publish", "box", "127.0.0.1:3000:8080/tcp4"]
        );
        assert_eq!(
            args(port_binding(
                "box",
                Some("::1"),
                Some(3000),
                8080,
                Some("tcp6"),
                false
            )),
            ["port", "unpublish", "box", "[::1]:3000:8080/tcp6"]
        );
        assert_eq!(port_spec(None, None, 8080, Some("tcp4")), "8080/tcp4");
        assert_eq!(port_spec(None, Some(4000), 8080, None), "4000:8080");
        assert_eq!(
            port_spec(Some("127.0.0.1"), None, 8080, Some("tcp4")),
            "8080/tcp4"
        );
    }

    #[test]
    fn mcp_url_registration_targets_the_requested_transport() {
        assert_eq!(
            args(mcp_add_url(
                "notion",
                "https://mcp.notion.com/mcp",
                Some(&McpRemote::default())
            )),
            [
                "mcp",
                "add",
                "notion",
                "--url",
                "https://mcp.notion.com/mcp"
            ]
        );
        assert_eq!(
            args(mcp_add_url(
                "registry",
                "https://registry.example/server.json",
                None
            )),
            [
                "mcp",
                "add",
                "registry",
                "--url",
                "https://registry.example/server.json",
                "--local"
            ]
        );
        assert_eq!(
            args(mcp_add_url(
                "slack",
                "https://mcp.example/mcp",
                Some(&McpRemote {
                    skip_auth: true,
                    client_id: "client-123",
                    ..Default::default()
                })
            )),
            [
                "mcp",
                "add",
                "slack",
                "--url",
                "https://mcp.example/mcp",
                "--skip-auth",
                "--client-id",
                "client-123"
            ]
        );
    }

    #[test]
    fn remote_settings_keep_header_values_out_of_argv() {
        let options = McpRemote {
            metadata: "/path with spaces/metadata.json",
            resource: "https://example.com/",
            callback_port: Some(8080),
            scopes: &["read".into(), "write".into()],
            header_names: vec!["Authorization", "X-Api-Key"],
            identity_headers: true,
            disable_http2: true,
            ..Default::default()
        };
        assert_eq!(
            args(mcp_add_url(
                "tools",
                "https://example.com/mcp",
                Some(&options)
            )),
            [
                "mcp",
                "add",
                "tools",
                "--url",
                "https://example.com/mcp",
                "--sandbox-identity-headers",
                "--disable-http2",
                "--oauth-authorization-server",
                "/path with spaces/metadata.json",
                "--resource",
                "https://example.com/",
                "--callback-port",
                "8080",
                "--scope",
                "read",
                "--scope",
                "write",
                "--header",
                "Authorization: ${header-authorization}",
                "--header",
                "X-Api-Key: ${header-x-api-key}"
            ]
        );
        assert_eq!(
            args(mcp_secret_create("tools", &mcp_header_key("X-Api-Key"))),
            ["secret", "set", "mcp:tools:header-x-api-key"]
        );
    }

    #[test]
    fn mcp_command_registration_keeps_arguments_in_one_csv_value() {
        assert_eq!(
            args(mcp_add_command(
                "github",
                "npx",
                &["@modelcontextprotocol/server-github".to_string()],
                None
            )),
            [
                "mcp",
                "add",
                "github",
                "--command",
                "npx",
                "--args",
                "@modelcontextprotocol/server-github"
            ]
        );
        assert_eq!(
            args(mcp_add_command(
                "postgres",
                "docker",
                &[
                    "run".to_string(),
                    "-i".to_string(),
                    "--rm".to_string(),
                    "mcp/postgres".to_string()
                ],
                Some("/srv/data")
            )),
            [
                "mcp",
                "add",
                "postgres",
                "--command",
                "docker",
                "--args",
                "run,-i,--rm,mcp/postgres",
                "--dir",
                "/srv/data"
            ]
        );
    }

    #[test]
    fn mcp_args_csv_escapes_values_that_would_split_the_record() {
        assert_eq!(csv_args(&[]), "");
        assert_eq!(
            csv_args(&["plain".to_string(), "two words".to_string()]),
            "plain,two words"
        );
        assert_eq!(csv_args(&["a,b".to_string()]), "\"a,b\"");
        assert_eq!(
            csv_args(&["he said \"hi\"".to_string(), "next".to_string()]),
            "\"he said \"\"hi\"\"\",next"
        );
        assert_eq!(csv_args(&["line\nbreak".to_string()]), "\"line\nbreak\"");
        assert_eq!(csv_args(&["".to_string(), "x".to_string()]), ",x");
        assert_eq!(csv_args(&["".to_string()]), "\"\"");
        assert_eq!(
            args(mcp_add_command("empty", "program", &["".to_string()], None)),
            [
                "mcp",
                "add",
                "empty",
                "--command",
                "program",
                "--args",
                "\"\""
            ]
        );
    }

    #[test]
    fn mcp_args_csv_preserves_a_quoted_shell_wrapper_as_one_argument() {
        let wrapper = r#"exec "$1" --sandy-mcp "$2""#;
        let encoded = csv_args(&[
            "-c".to_string(),
            wrapper.to_string(),
            "sandy-mcp".to_string(),
            "/opt/Sandy".to_string(),
            "credential-id".to_string(),
        ]);
        assert_eq!(
            encoded,
            "-c,\"exec \"\"$1\"\" --sandy-mcp \"\"$2\"\"\",sandy-mcp,/opt/Sandy,credential-id"
        );
    }

    #[test]
    fn mcp_sandbox_commands_identify_name_and_sandbox() {
        assert_eq!(
            args(mcp_remove("notion")),
            ["mcp", "rm", "--force", "notion"]
        );
        assert_eq!(args(mcp_auth("notion")), ["mcp", "auth", "notion"]);
        assert_eq!(
            args(mcp_inspect("notion")),
            ["mcp", "inspect", "notion", "--json"]
        );
        assert_eq!(
            args(mcp_load("notion", "box")),
            ["mcp", "load", "notion", "--sandbox", "box"]
        );
        assert_eq!(
            args(mcp_unload("notion", "box")),
            ["mcp", "unload", "notion", "--sandbox", "box"]
        );
        assert_eq!(args(sandbox_inspect("box")), ["inspect", "box", "--json"]);
    }

    #[test]
    fn dynamic_commands_keep_each_value_in_its_own_argument() {
        assert_eq!(
            args(sandbox_start("box")),
            ["run", "--detach", "--name", "box"]
        );
        assert_eq!(args(sandbox_stop("box")), ["stop", "box"]);
        assert_eq!(args(sandbox_remove("box")), ["rm", "--force", "box"]);
        assert_eq!(
            args(settings_set("proxy", "http://p:1")),
            ["settings", "set", "proxy", "http://p:1"]
        );
        assert_eq!(
            args(settings_get("clipboard.imagePaste")),
            ["settings", "get", "clipboard.imagePaste", "--json"]
        );
        assert_eq!(
            args(settings_unset("proxy")),
            ["settings", "unset", "proxy"]
        );
        assert_eq!(
            args(secret_set("github", Some("box"))),
            ["secret", "set", "github", "-f", "--sandbox", "box"]
        );
        assert_eq!(
            args(secret_set("github", None)),
            ["secret", "set", "github", "-f"]
        );
        assert_eq!(
            args(secret_remove("github", Some("box"))),
            ["secret", "rm", "github", "-f", "--sandbox", "box"]
        );
        assert_eq!(
            args(interactive_exec("box", "/bin/bash")),
            ["exec", "-it", "box", "/bin/bash"]
        );
        assert_eq!(
            args(create_environment("box", "/tmp/sbxenv.yaml")),
            [
                "env",
                "create",
                "--force",
                "--name",
                "box",
                "/tmp/sbxenv.yaml"
            ]
        );
        assert_eq!(
            args(create_environment_files(
                "box",
                &["/proj/sbxenv.yaml", "/launches/1/override.yaml"]
            )),
            [
                "env",
                "create",
                "--force",
                "--name",
                "box",
                "/proj/sbxenv.yaml",
                "/launches/1/override.yaml"
            ]
        );
    }
}
