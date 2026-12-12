//! Argument lists for the `sbx` subcommands Sandy invokes.
//!
//! Constructors only describe the CLI surface; they do not validate operands,
//! decide when to run, or execute. Those are application concerns.

/// One `sbx` invocation, kept as owned strings so callers can build it from
/// runtime values and hand it to [`crate::sbx::cli`].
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

pub fn sandbox_stop(name: &str) -> CommandLine {
    CommandLine::new(["stop", name])
}

pub fn sandbox_remove(name: &str) -> CommandLine {
    CommandLine::new(["rm", "--force", name])
}

pub fn create_environment(name: &str, path: &str) -> CommandLine {
    CommandLine::new(["env", "create", "--force", "--name", name, path])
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

/// `sbx exec -it <sandbox> <program>`: resumes a stopped sandbox and needs no
/// SSH setup.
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
    }
}
