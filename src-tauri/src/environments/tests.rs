// Tests may unwrap/expect freely — a panic is exactly the failure mode we want.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use super::LIBRARY;
use super::launch::launch_template;
use super::launch::{SandboxRuntime, launch_with};
use super::library::{
    SaveTemplateRequest, TemplateRecord, TemplateSource, UpdateTemplateRequest, WorkspaceMount,
    add_local_template, delete_template, list_templates, read_template_details, save_template,
    template_warnings, update_template, update_template_yaml,
};
use super::source_policy::{
    ensure_source_trusted_with, prefix_matches, trust_source_with, trusted_sources_with,
};
use super::validation::{path_string, validate_name};
use crate::catalog::{KitArgument, KitOption};
use crate::progress::LaunchProgress;
use crate::storage::unique_id;
use sandy_external::environment::Environment;

/// Collects the phases reported during a launch so tests can assert on the progress sequence the frontend will render.
#[derive(Default)]
struct ProgressLog(Vec<LaunchProgress>);

impl ProgressLog {
    fn sink(&mut self) -> impl FnMut(LaunchProgress) + '_ {
        |progress| self.0.push(progress)
    }
}

#[derive(Default)]
struct MockRuntime {
    calls: Vec<Vec<String>>,
    existing: bool,
    fail_create: bool,
    fail_start: bool,
    /// `kit.allowedSources` prefixes returned when launch checks trust.
    trusted: Vec<String>,
}

fn assert_library_available() {
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
    while LIBRARY.try_lock().is_err() {
        assert!(
            std::time::Instant::now() < deadline,
            "library lock held during CLI work"
        );
        std::thread::yield_now();
    }
}

impl SandboxRuntime for MockRuntime {
    fn run(&mut self, args: &[&str]) -> Result<String, String> {
        assert_library_available();
        self.calls
            .push(args.iter().map(|arg| arg.to_string()).collect());
        if args.first() == Some(&"settings") {
            return Ok(serde_json::json!({
                "source": "override",
                "value": self.trusted,
            })
            .to_string());
        }
        if self.fail_create {
            return Err("create failed".into());
        }
        Ok("created".into())
    }

    fn exists(&mut self, name: &str) -> Result<bool, String> {
        assert_library_available();
        self.calls.push(vec!["exists".into(), name.into()]);
        Ok(self.existing)
    }

    fn start(&mut self, name: &str, line: &mut dyn FnMut(&str)) -> Result<String, String> {
        assert_library_available();
        self.calls.push(vec![
            "run".into(),
            "--detach".into(),
            "--name".into(),
            name.into(),
        ]);
        line("starting sandbox");
        if self.fail_start {
            return Err("start failed".into());
        }
        Ok("started".into())
    }

    fn create_streaming(
        &mut self,
        args: &[&str],
        line: &mut dyn FnMut(&str),
    ) -> Result<String, String> {
        if !self.fail_create {
            line("pulling docker.io/team/claude:1.0");
        }
        self.run(args)
    }
}

struct Fixture {
    base: PathBuf,
    root: PathBuf,
    workspace: PathBuf,
}
impl Fixture {
    fn new() -> Self {
        let base = std::env::temp_dir().join(format!("sandy-env-{}", unique_id()));
        let root = base.join("app-data");
        let workspace = base.join("workspace");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::create_dir_all(&workspace).unwrap();
        Self {
            base,
            root,
            workspace,
        }
    }
    fn request(&self) -> SaveTemplateRequest {
        SaveTemplateRequest {
            name: "example".into(),
            workspace: path_string(&self.workspace).unwrap(),
            workspace_clone: false,
            additional_workspaces: vec![],
            agent: kit("claude", "workload", 3, "builtin"),
            mixins: vec![],
            arguments: BTreeMap::new(),
            mcp_servers: vec![],
            save_path: None,
        }
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.base);
    }
}
fn kit(name: &str, kind: &str, version: u8, provider: &str) -> KitOption {
    KitOption {
        id: name.into(),
        name: name.into(),
        display_name: None,
        description: String::new(),
        source: if provider == "builtin" {
            name.into()
        } else {
            format!("docker.io/team/{name}:1.0")
        },
        schema_version: version,
        kind: kind.into(),
        provider_id: provider.into(),
        required_agent: None,
        reference: None,
        arguments: vec![],
        credentials: vec![],
    }
}

#[test]
fn environment_names_mirror_the_frontend_validation_rules() {
    // The wizard's live validation must accept exactly what save/launch accept; widening or narrowing one side without the other blocks edits.
    for name in [
        "web-app", "app.v2", "my_app", "a", "my-app-", "a..b", "default",
    ] {
        assert!(validate_name(name).is_ok(), "{name} should be accepted");
    }
    assert!(validate_name(&"a".repeat(128)).is_ok());
    let too_long = "a".repeat(129);
    for name in ["", "my app", "-app", "app/name", too_long.as_str()] {
        assert!(validate_name(name).is_err(), "{name} should be rejected");
    }
}

#[test]
fn rejects_version_mixing_required_agent_and_duplicate_names() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    request.mixins.push(kit("browser", "mixin", 2, "hub"));
    assert!(
        save_template(&fixture.root, request.clone())
            .unwrap_err()
            .contains("cannot be combined")
    );
    request.mixins[0].schema_version = 3;
    request.mixins[0].required_agent = Some("codex".into());
    assert!(
        save_template(&fixture.root, request.clone())
            .unwrap_err()
            .contains("requires agent codex")
    );
    request.mixins[0] = kit("claude", "mixin", 3, "hub");
    assert!(
        save_template(&fixture.root, request)
            .unwrap_err()
            .contains("unique")
    );
}

#[test]
fn argument_patterns_match_whole_values_and_ignore_uncompilable_regexes() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    request.agent = kit("custom", "agent", 2, "hub");
    request.agent.arguments.push(KitArgument {
        name: "version".into(),
        description: String::new(),
        required: false,
        default: None,
        choices: vec![],
        pattern: Some("^$|^v[0-9]+$".into()),
    });
    request.agent.arguments.push(KitArgument {
        name: "uncompilable".into(),
        description: String::new(),
        required: false,
        default: None,
        choices: vec![],
        pattern: Some("(?<".into()),
    });
    request.arguments.insert(
        "custom".into(),
        BTreeMap::from([
            ("version".into(), "v12".into()),
            ("uncompilable".into(), "anything".into()),
        ]),
    );
    request
        .arguments
        .get_mut("custom")
        .unwrap()
        .insert("version".into(), "version/v12".into());
    let error = save_template(&fixture.root, request.clone()).unwrap_err();
    assert!(error.contains("version"), "{error}");
    assert!(error.contains("pattern"), "{error}");

    request
        .arguments
        .get_mut("custom")
        .unwrap()
        .insert("version".into(), "v12".into());
    assert!(save_template(&fixture.root, request).is_ok());
}

#[test]
fn structural_yaml_arguments_and_custom_agent_sources_round_trip() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    request.agent = kit("custom", "agent", 2, "hub");
    request.agent.arguments.push(KitArgument {
        name: "message".into(),
        description: String::new(),
        required: true,
        default: None,
        choices: vec![],
        pattern: None,
    });
    let value = "true: 'quoted'\nnew: [items]\\\"${{ env.args.not_an_expression }}";
    request.arguments.insert(
        "custom".into(),
        BTreeMap::from([("message".into(), value.into())]),
    );
    let saved = save_template(&fixture.root, request).unwrap();
    let environment: Environment = serde_yaml_ng::from_str(&saved.content).unwrap();
    assert_eq!(environment.schema_version, "1");
    assert_eq!(environment.agent, "custom");
    assert_eq!(environment.kits[0].source(), "docker.io/team/custom:1.0");
    assert_eq!(environment.kits[0].arguments()["message"], value);
    assert_eq!(
        list_templates(&fixture.root).unwrap()[0].content,
        saved.content
    );
}

#[test]
fn interpolation_sequences_in_agent_and_sources_are_escaped() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    // Agent names and kit sources come from remote kit descriptors, so a `${{` sequence there is attacker-controlled input to sbx's interpolation.
    request.agent = kit("a${{x}", "agent", 2, "hub");
    let saved = save_template(&fixture.root, request).unwrap();
    let environment: Environment = serde_yaml_ng::from_str(&saved.content).unwrap();
    // The written YAML carries the neutralized form wherever sbx re-parses, and reads back as the raw value.
    assert_eq!(environment.agent, "a$${{x}");
    assert_eq!(environment.agent_name(), "a${{x}");
    assert_eq!(environment.kits[0].source(), "docker.io/team/a${{x}:1.0");
}

#[test]
fn v3_workload_is_first_kit_and_persistence_reads_disk() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    request.agent = kit("sbx-kit-claude", "workload", 3, "hub");
    request.mixins.push(kit("browser", "mixin", 3, "hub"));
    let saved = save_template(&fixture.root, request).unwrap();
    let environment: Environment = serde_yaml_ng::from_str(&saved.content).unwrap();
    assert_eq!(environment.kits.len(), 2);
    assert_eq!(
        environment.kits[0].source(),
        "docker.io/team/sbx-kit-claude:1.0"
    );
    std::fs::write(
        &saved.path,
        saved.content.replace("name: example", "name: changed"),
    )
    .unwrap();
    assert_eq!(list_templates(&fixture.root).unwrap()[0].name, "changed");
    std::fs::remove_file(&saved.path).unwrap();
    assert!(list_templates(&fixture.root).unwrap().is_empty());
    let warnings = template_warnings(&fixture.root).unwrap();
    assert_eq!(warnings.len(), 1);
    assert!(warnings[0].contains(&saved.path));
}

#[test]
fn stale_template_does_not_hide_readable_library_entries() {
    let fixture = Fixture::new();
    let readable = save_template(&fixture.root, fixture.request()).unwrap();
    let invalid = save_template(&fixture.root, fixture.request()).unwrap();
    std::fs::write(&invalid.path, "invalid: [yaml").unwrap();

    let templates = list_templates(&fixture.root).unwrap();
    assert_eq!(templates.len(), 1);
    assert_eq!(templates[0].id, readable.id);
    let warnings = template_warnings(&fixture.root).unwrap();
    assert_eq!(warnings.len(), 1);
    assert!(warnings[0].contains(&invalid.path));
    assert!(warnings[0].contains("invalid environment YAML"));
}

#[test]
fn manually_edited_templates_stay_listed_without_warnings() {
    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    // Manual edits that keep the YAML a valid environment must not hide the template behind warnings: the list reflects the file as it is on disk, and launch or editing surface any drift from the recorded kits.
    let edited = saved
        .content
        .replace("name: example", "name: My Template")
        .replace("agent: claude", "agent: codex");
    std::fs::write(&saved.path, edited).unwrap();

    let templates = list_templates(&fixture.root).unwrap();
    assert_eq!(templates.len(), 1);
    assert_eq!(templates[0].id, saved.id);
    assert_eq!(templates[0].name, "My Template");
    assert_eq!(templates[0].agent, "codex");
    assert!(template_warnings(&fixture.root).unwrap().is_empty());
}

#[test]
fn delete_template_removes_record_file_and_empty_library_directory() {
    let fixture = Fixture::new();
    let library_owned = save_template(&fixture.root, fixture.request()).unwrap();
    let mut custom = fixture.request();
    let custom_directory = fixture.base.join("custom");
    std::fs::create_dir(&custom_directory).unwrap();
    custom.save_path = Some(path_string(&custom_directory.join("sbxenv.yaml")).unwrap());
    let custom = save_template(&fixture.root, custom).unwrap();

    delete_template(&fixture.root, &library_owned.id).unwrap();
    assert!(!std::fs::exists(&library_owned.path).unwrap());
    assert!(
        !fixture
            .root
            .join("templates")
            .join(&library_owned.id)
            .exists()
    );
    let remaining = list_templates(&fixture.root).unwrap();
    assert_eq!(remaining.len(), 1);
    assert_eq!(remaining[0].id, custom.id);
    assert!(template_warnings(&fixture.root).unwrap().is_empty());

    // Custom-location files are deleted too, and a missing file is already gone: the stale record is still removed.
    delete_template(&fixture.root, &custom.id).unwrap();
    assert!(!std::fs::exists(&custom.path).unwrap());
    assert!(list_templates(&fixture.root).unwrap().is_empty());
    assert!(template_warnings(&fixture.root).unwrap().is_empty());

    assert_eq!(
        delete_template(&fixture.root, "unknown-id").unwrap_err(),
        "Unknown saved template"
    );
}

#[test]
fn prevents_workspace_files_and_overwrite() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    request.save_path = Some(path_string(&fixture.workspace.join("sbxenv.yaml")).unwrap());
    assert!(
        save_template(&fixture.root, request.clone())
            .unwrap_err()
            .contains("outside")
    );
    let existing = fixture.base.join("important.yaml");
    std::fs::write(&existing, "important").unwrap();
    request.save_path = Some(path_string(&existing).unwrap());
    assert!(
        save_template(&fixture.root, request)
            .unwrap_err()
            .contains("never overwritten")
    );
    assert_eq!(std::fs::read_to_string(existing).unwrap(), "important");
}

#[test]
fn launches_noninteractively_with_name_workspace_override_and_no_mutation() {
    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    let other = fixture.base.join("other workspace");
    std::fs::create_dir(&other).unwrap();
    let mut runtime = MockRuntime::default();
    let mut progress = ProgressLog::default();
    let result = launch_with(
        &fixture.root,
        &saved.id,
        Some("second".into()),
        Some(path_string(&other).unwrap()),
        &mut runtime,
        &mut progress.sink(),
    )
    .unwrap();
    assert!(!result.resumed);
    assert!(
        result
            .summary
            .contains("Created and started sandbox second")
    );
    assert_eq!(runtime.calls[0], ["exists", "second"]);
    assert_eq!(
        &runtime.calls[1][..5],
        ["env", "create", "--force", "--name", "second"]
    );
    assert_eq!(runtime.calls[2], ["run", "--detach", "--name", "second"]);
    assert_eq!(
        progress.0,
        [
            LaunchProgress::Preparing,
            LaunchProgress::Output {
                line: "pulling docker.io/team/claude:1.0".into(),
            },
            LaunchProgress::Starting,
            LaunchProgress::Output {
                line: "starting sandbox".into(),
            },
            LaunchProgress::Ready,
        ]
    );
    let launch: Environment =
        serde_yaml_ng::from_str(&std::fs::read_to_string(&runtime.calls[1][5]).unwrap()).unwrap();
    assert_eq!(
        launch.workspace.unwrap().path(),
        path_string(&other).unwrap()
    );
    assert_eq!(std::fs::read_to_string(saved.path).unwrap(), saved.content);
}

#[test]
fn existing_sandbox_is_resumed_without_recreating_environment() {
    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    let mut runtime = MockRuntime {
        existing: true,
        ..Default::default()
    };
    let mut progress = ProgressLog::default();
    let result = launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut progress.sink(),
    )
    .unwrap();
    assert!(result.resumed);
    assert!(result.summary.contains("Started existing sandbox example"));
    assert_eq!(
        runtime.calls,
        [
            vec!["exists", "example"],
            vec!["run", "--detach", "--name", "example"]
        ]
    );
    // A resume runs the CLI too, so its startup output must reach the log.
    assert_eq!(
        progress.0,
        [
            LaunchProgress::Starting,
            LaunchProgress::Output {
                line: "starting sandbox".into(),
            },
            LaunchProgress::Ready,
        ]
    );
    assert!(!fixture.root.join("launches").exists());
}

#[test]
fn create_failure_does_not_attempt_to_start() {
    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    let mut runtime = MockRuntime {
        fail_create: true,
        ..Default::default()
    };
    let error = launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap_err();
    assert!(error.contains("Environment creation failed"));
    assert!(!error.contains("sbx mcp"));
    assert_eq!(runtime.calls.len(), 2);
}

#[test]
fn update_template_rewrites_file_and_record_in_place() {
    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    let mut browser = kit("browser", "mixin", 3, "hub");
    browser.arguments.push(KitArgument {
        name: "region".into(),
        description: String::new(),
        required: false,
        default: None,
        choices: vec![],
        pattern: None,
    });
    let update = UpdateTemplateRequest {
        name: "renamed".into(),
        workspace: path_string(&fixture.workspace).unwrap(),
        workspace_clone: false,
        additional_workspaces: vec![],
        agent: saved_agent(),
        mixins: vec![browser],
        arguments: BTreeMap::from([(
            "browser".into(),
            BTreeMap::from([("region".into(), "eu".into())]),
        )]),
        mcp_servers: vec![],
    };
    let updated = update_template(&fixture.root, &saved.id, update).unwrap();
    assert_eq!(updated.id, saved.id);
    assert_eq!(updated.name, "renamed");
    assert_eq!(updated.path, saved.path);
    assert_eq!(updated.agent, "claude");
    // Same file, rewritten content: the record and YAML stay in sync. The built-in agent contributes no kit entry; only the mixin is listed.
    let content = std::fs::read_to_string(&saved.path).unwrap();
    let environment: Environment = serde_yaml_ng::from_str(&content).unwrap();
    assert_eq!(environment.name, "renamed");
    assert_eq!(environment.kits.len(), 1);
    assert_eq!(environment.kits[0].source(), "docker.io/team/browser:1.0");
    assert_eq!(environment.kits[0].arguments()["region"], "eu");
    let listed = list_templates(&fixture.root).unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, saved.id);
    assert_eq!(listed[0].name, "renamed");
    assert!(template_warnings(&fixture.root).unwrap().is_empty());
}

#[test]
fn mcp_servers_round_trip_through_the_post_create_hook() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    request.mcp_servers = vec!["notion".into(), "linear".into()];
    let saved = save_template(&fixture.root, request).unwrap();
    assert_eq!(saved.mcp_servers, ["notion", "linear"]);
    let environment: Environment = serde_yaml_ng::from_str(&saved.content).unwrap();
    assert!(environment.lifecycle.is_some());
    assert_eq!(environment.mcp_servers(), ["notion", "linear"]);
    assert!(saved.content.contains("postCreate"));
    // The hook lives in the environment file, not in library metadata.
    let library = std::fs::read_to_string(fixture.root.join("templates.json")).unwrap();
    assert!(!library.contains("notion"));

    assert_eq!(
        read_template_details(&fixture.root, &saved.id)
            .unwrap()
            .template
            .mcp_servers,
        ["notion", "linear"]
    );
    assert_eq!(
        list_templates(&fixture.root).unwrap()[0].mcp_servers,
        ["notion", "linear"]
    );

    // A launch snapshot keeps the hooks when the sandbox name is overridden.
    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &saved.id,
        Some("second".into()),
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    let launch: Environment =
        serde_yaml_ng::from_str(&std::fs::read_to_string(&runtime.calls[1][5]).unwrap()).unwrap();
    assert_eq!(launch.mcp_servers(), ["notion", "linear"]);
    let commands = &launch.lifecycle.as_ref().unwrap().post_create;
    assert!(
        commands
            .iter()
            .all(|command| command.command.contains(&format!(
                "--sandbox \"{}\"",
                sandy_external::environment::mcp_sandbox_name_token()
            )))
    );
    assert_eq!(std::fs::read_to_string(&saved.path).unwrap(), saved.content);
}

#[test]
fn update_template_rewrites_and_clears_mcp_servers() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    request.mcp_servers = vec!["notion".into(), "linear".into()];
    let saved = save_template(&fixture.root, request).unwrap();

    let update = UpdateTemplateRequest {
        name: "example".into(),
        workspace: path_string(&fixture.workspace).unwrap(),
        workspace_clone: false,
        additional_workspaces: vec![],
        agent: saved_agent(),
        mixins: vec![],
        arguments: BTreeMap::new(),
        mcp_servers: vec!["notion".into()],
    };
    let updated = update_template(&fixture.root, &saved.id, update).unwrap();
    assert_eq!(updated.path, saved.path);
    assert_eq!(updated.mcp_servers, ["notion"]);
    let content = std::fs::read_to_string(&saved.path).unwrap();
    let environment: Environment = serde_yaml_ng::from_str(&content).unwrap();
    assert_eq!(environment.mcp_servers(), ["notion"]);
    assert!(!content.contains("linear"));

    // Saving an empty selection removes the hook entirely.
    let update = UpdateTemplateRequest {
        name: "example".into(),
        workspace: path_string(&fixture.workspace).unwrap(),
        workspace_clone: false,
        additional_workspaces: vec![],
        agent: saved_agent(),
        mixins: vec![],
        arguments: BTreeMap::new(),
        mcp_servers: vec![],
    };
    let cleared = update_template(&fixture.root, &saved.id, update).unwrap();
    assert!(cleared.mcp_servers.is_empty());
    let content = std::fs::read_to_string(&saved.path).unwrap();
    let environment: Environment = serde_yaml_ng::from_str(&content).unwrap();
    assert!(environment.lifecycle.is_none());
    assert!(environment.mcp_servers().is_empty());
    assert!(!content.contains("notion"));
}

#[test]
fn mcp_servers_are_validated_before_any_file_is_written() {
    let fixture = Fixture::new();
    for invalid in ["none", "NoNe", "--all", "a b", "a,b", "../x", ""] {
        let mut request = fixture.request();
        request.mcp_servers = vec![invalid.into()];
        let error = save_template(&fixture.root, request).unwrap_err();
        assert!(
            error.contains("Invalid MCP server name"),
            "{invalid:?}: {error}"
        );
    }
    let mut duplicate = fixture.request();
    duplicate.mcp_servers = vec!["notion".into(), "notion".into()];
    assert!(
        save_template(&fixture.root, duplicate)
            .unwrap_err()
            .contains("more than once")
    );
    assert!(!fixture.root.join("templates.json").exists());
    assert!(!fixture.root.join("templates").exists());
    assert!(list_templates(&fixture.root).unwrap().is_empty());
}

#[test]
fn update_rejects_invalid_mcp_servers_without_rewriting_the_template() {
    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    for names in [
        vec!["--all".into()],
        vec!["none".into()],
        vec!["notion".into(), "notion".into()],
    ] {
        let update = UpdateTemplateRequest {
            name: "example".into(),
            workspace: path_string(&fixture.workspace).unwrap(),
            workspace_clone: false,
            additional_workspaces: vec![],
            agent: saved_agent(),
            mixins: vec![],
            arguments: BTreeMap::new(),
            mcp_servers: names,
        };
        let error = update_template(&fixture.root, &saved.id, update).unwrap_err();
        assert!(
            error.contains("Invalid MCP server name") || error.contains("more than once"),
            "{error}"
        );
        assert_eq!(std::fs::read_to_string(&saved.path).unwrap(), saved.content);
    }
}

#[test]
fn resuming_an_existing_sandbox_does_not_replay_mcp_post_create_hooks() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    request.mcp_servers = vec!["notion".into()];
    let saved = save_template(&fixture.root, request).unwrap();
    let mut runtime = MockRuntime {
        existing: true,
        ..Default::default()
    };
    let mut progress = ProgressLog::default();
    let result = launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut progress.sink(),
    )
    .unwrap();
    assert!(result.resumed);
    assert!(result.summary.contains("Started existing sandbox example"));
    assert_eq!(
        runtime.calls,
        [
            vec!["exists", "example"],
            vec!["run", "--detach", "--name", "example"]
        ]
    );
    assert!(!fixture.root.join("launches").exists());
    assert_eq!(std::fs::read_to_string(saved.path).unwrap(), saved.content);
}

#[test]
fn create_failure_with_mcp_servers_explains_registration_and_manual_load() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    request.mcp_servers = vec!["notion".into()];
    let saved = save_template(&fixture.root, request).unwrap();
    let mut runtime = MockRuntime {
        fail_create: true,
        ..Default::default()
    };
    let error = launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap_err();
    assert!(error.contains("Environment creation failed"));
    assert!(error.contains("sbx mcp ls"), "{error}");
    assert!(error.contains("sbx mcp auth"), "{error}");
    assert!(error.contains("sbx mcp load"), "{error}");
    assert!(error.contains("--sandbox example"), "{error}");
}

fn saved_agent() -> crate::catalog::KitOption {
    kit("claude", "workload", 3, "builtin")
}

#[cfg(unix)]
#[test]
fn update_template_refuses_a_symlinked_file_and_leaves_the_target_untouched() {
    use std::os::unix::fs::symlink;

    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    // The saved template file is replaced by a symlink; the update must not follow it, whether the target is a normal host file or a file the workspace guard is supposed to protect.
    let victims = [
        fixture.base.join("outside.txt"),
        fixture.workspace.join("inside.txt"),
    ];
    for victim in victims {
        std::fs::write(&victim, "important").unwrap();
        let _ = std::fs::remove_file(&saved.path);
        symlink(&victim, &saved.path).unwrap();
        let update = UpdateTemplateRequest {
            name: "pwned".into(),
            workspace: path_string(&fixture.workspace).unwrap(),
            workspace_clone: false,
            additional_workspaces: vec![],
            agent: saved_agent(),
            mixins: vec![],
            arguments: BTreeMap::new(),
            mcp_servers: vec![],
        };
        let error = update_template(&fixture.root, &saved.id, update).unwrap_err();
        assert!(
            error.contains("symlink"),
            "unexpected error for {}: {error}",
            victim.display()
        );
        assert_eq!(std::fs::read_to_string(&victim).unwrap(), "important");
        assert!(
            std::fs::symlink_metadata(&saved.path)
                .unwrap()
                .file_type()
                .is_symlink(),
            "the template symlink was replaced for {}",
            victim.display()
        );
    }
}

#[cfg(unix)]
#[test]
fn update_template_rejects_a_template_directory_that_resolves_inside_the_workspace() {
    use std::os::unix::fs::symlink;

    let fixture = Fixture::new();
    let victim = fixture.workspace.join("sbxenv.yaml");
    std::fs::write(&victim, "important").unwrap();
    // The recorded path names a directory outside the workspace, but that directory was later replaced by a link into the workspace.
    let link = fixture.base.join("linked");
    symlink(&fixture.workspace, &link).unwrap();
    let recorded = link.join("sbxenv.yaml");
    write_library(
        &fixture.root,
        &[TemplateRecord {
            id: "linked".into(),
            path: path_string(&recorded).unwrap(),
            source: TemplateSource::Managed,
            agent: Some(saved_agent()),
            mixins: vec![],
        }],
    );
    let update = UpdateTemplateRequest {
        name: "pwned".into(),
        workspace: path_string(&fixture.workspace).unwrap(),
        workspace_clone: false,
        additional_workspaces: vec![],
        agent: saved_agent(),
        mixins: vec![],
        arguments: BTreeMap::new(),
        mcp_servers: vec![],
    };
    let error = update_template(&fixture.root, "linked", update).unwrap_err();
    assert!(error.contains("outside"), "unexpected error: {error}");
    assert_eq!(std::fs::read_to_string(&victim).unwrap(), "important");
}

#[cfg(unix)]
#[test]
fn update_template_preserves_file_permissions() {
    use std::os::unix::fs::PermissionsExt;

    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    std::fs::set_permissions(&saved.path, std::fs::Permissions::from_mode(0o600)).unwrap();
    let update = UpdateTemplateRequest {
        name: "renamed".into(),
        workspace: path_string(&fixture.workspace).unwrap(),
        workspace_clone: false,
        additional_workspaces: vec![],
        agent: saved_agent(),
        mixins: vec![],
        arguments: BTreeMap::new(),
        mcp_servers: vec![],
    };
    update_template(&fixture.root, &saved.id, update).unwrap();
    let mode = std::fs::metadata(&saved.path).unwrap().permissions().mode() & 0o777;
    assert_eq!(mode, 0o600);
}

#[cfg(unix)]
#[test]
fn failed_template_write_removes_the_temporary_file() {
    let fixture = Fixture::new();
    // A directory at the destination fails the final content check after sync.
    let target = fixture.base.join("existing-directory");
    std::fs::create_dir(&target).unwrap();
    let permissions = std::fs::metadata(&fixture.root).unwrap().permissions();
    let error = super::library::write_template(&target, "content", permissions, "").unwrap_err();
    assert!(error.contains("Cannot update"), "unexpected error: {error}");
    let leftovers: Vec<String> = std::fs::read_dir(&fixture.base)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .filter(|name| name.ends_with(".tmp"))
        .collect();
    assert!(
        leftovers.is_empty(),
        "temporary files left behind: {leftovers:?}"
    );
}

#[test]
fn update_template_validates_like_save_and_keeps_location_on_failure() {
    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    // A v3 agent cannot mix with a v2 mixin.
    let update = UpdateTemplateRequest {
        name: "renamed".into(),
        workspace: String::new(),
        workspace_clone: false,
        additional_workspaces: vec![],
        agent: saved_agent(),
        mixins: vec![kit("browser", "mixin", 2, "hub")],
        arguments: BTreeMap::new(),
        mcp_servers: vec![],
    };
    assert!(
        update_template(&fixture.root, &saved.id, update)
            .unwrap_err()
            .contains("cannot be combined")
    );
    // The failed update leaves the saved template untouched.
    assert_eq!(std::fs::read_to_string(&saved.path).unwrap(), saved.content);
    let listed = list_templates(&fixture.root).unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].name, "example");
    // Unknown ids are rejected, mirroring delete_template.
    let update = UpdateTemplateRequest {
        name: "renamed".into(),
        workspace: String::new(),
        workspace_clone: false,
        additional_workspaces: vec![],
        agent: saved_agent(),
        mixins: vec![],
        arguments: BTreeMap::new(),
        mcp_servers: vec![],
    };
    assert_eq!(
        update_template(&fixture.root, "unknown-id", update).unwrap_err(),
        "Unknown saved template"
    );
}

/// Writes a template library record directly, simulating a file saved by an older app build whose serialized kit metadata differs from today's.
fn write_library(root: &Path, records: &[TemplateRecord]) {
    std::fs::write(
        root.join("templates.json"),
        serde_json::to_vec(records).unwrap(),
    )
    .unwrap();
}

#[test]
fn legacy_builtin_v2_records_upgrade_to_v3_on_read() {
    let fixture = Fixture::new();

    // A record saved before built-in agents became v3 workloads: the built-in agent carries v2 agent metadata next to a v2 mixin, and the file lists only the mixin (built-ins never contributed a kit entry).
    let mixed = fixture.base.join("mixed.yaml");
    std::fs::write(
        &mixed,
        format!(
            "schemaVersion: \"1\"\nname: example\nagent: claude\nworkspace: {}\nkits:\n  - docker.io/team/browser:1.0\n",
            path_string(&fixture.workspace).unwrap()
        ),
    )
    .unwrap();
    write_library(
        &fixture.root,
        &[TemplateRecord {
            id: "legacy".into(),
            path: path_string(&mixed).unwrap(),
            source: TemplateSource::Managed,
            agent: Some(kit("claude", "agent", 2, "builtin")),
            mixins: vec![kit("browser", "mixin", 2, "hub")],
        }],
    );

    // The built-in agent reads back as the v3 workload sbx now resolves, so the saved v2 mixin no longer combines: launching is rejected before any sandbox work happens.
    let listed = list_templates(&fixture.root).unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].kit_version, Some(3));
    let mut runtime = MockRuntime::default();
    let error = launch_with(
        &fixture.root,
        "legacy",
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap_err();
    assert!(error.contains("cannot be combined"));
    assert!(runtime.calls.is_empty());

    // Without mixins there is nothing to combine against: the upgraded record keeps launching as the v3 workload it now is.
    let alone = fixture.base.join("alone.yaml");
    std::fs::write(
        &alone,
        format!(
            "schemaVersion: \"1\"\nname: example\nagent: claude\nworkspace: {}\n",
            path_string(&fixture.workspace).unwrap()
        ),
    )
    .unwrap();
    write_library(
        &fixture.root,
        &[TemplateRecord {
            id: "legacy".into(),
            path: path_string(&alone).unwrap(),
            source: TemplateSource::Managed,
            agent: Some(kit("claude", "agent", 2, "builtin")),
            mixins: vec![],
        }],
    );
    let mut runtime = MockRuntime::default();
    let result = launch_with(
        &fixture.root,
        "legacy",
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    assert!(!result.resumed);
    assert!(
        result
            .summary
            .contains("Created and started sandbox example")
    );
}

#[test]
fn template_details_expose_kit_metadata_and_pinned_arguments() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    request.agent = kit("custom", "agent", 2, "hub");
    request.agent.arguments.push(KitArgument {
        name: "message".into(),
        description: String::new(),
        required: false,
        default: None,
        choices: vec![],
        pattern: None,
    });
    let mut browser = kit("browser", "mixin", 2, "hub");
    browser.arguments.push(KitArgument {
        name: "region".into(),
        description: String::new(),
        required: false,
        default: None,
        choices: vec![],
        pattern: None,
    });
    request.mixins.push(browser);
    request.arguments.insert(
        "custom".into(),
        BTreeMap::from([("message".into(), "hello".into())]),
    );
    request.arguments.insert(
        "browser".into(),
        BTreeMap::from([("region".into(), "eu".into())]),
    );
    let saved = save_template(&fixture.root, request).unwrap();
    let details = read_template_details(&fixture.root, &saved.id).unwrap();
    assert_eq!(details.template.id, saved.id);
    assert_eq!(details.agent.id, "custom");
    assert_eq!(details.mixins.len(), 1);
    // Arguments are keyed by kit id, ready for the wizard's values state.
    assert_eq!(details.arguments["custom"]["message"], "hello");
    assert_eq!(details.arguments["browser"]["region"], "eu");
    assert_eq!(
        read_template_details(&fixture.root, "unknown-id").unwrap_err(),
        "Unknown saved template"
    );
}

#[test]
fn launch_failure_reports_created_environment_and_retry_command() {
    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    let mut runtime = MockRuntime {
        fail_start: true,
        ..Default::default()
    };
    let error = launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap_err();
    assert!(error.contains("was created, but it could not be started"));
    assert!(error.contains("sbx run --detach --name example"));
    assert_eq!(runtime.calls.len(), 3);
    assert_eq!(std::fs::read_to_string(saved.path).unwrap(), saved.content);
}

#[test]
#[cfg(unix)]
fn production_launch_starts_through_sbx_and_resumes_without_create() {
    use std::os::unix::fs::PermissionsExt;

    struct RestorePath(Option<std::ffi::OsString>);
    impl Drop for RestorePath {
        fn drop(&mut self) {
            if let Some(path) = &self.0 {
                crate::sbx::test_env::set_var("PATH", path);
            } else {
                crate::sbx::test_env::remove_var("PATH");
            }
        }
    }

    let _guard = crate::sbx::test_env::CLI_TEST_ENV_LOCK
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    let executable = fixture.base.join("sbx");
    std::fs::write(
        &executable,
        r#"#!/bin/sh
base="${0%/*}"
printf '%s\n' "$*" >> "$base/commands"
case "$1" in
  ls)
if [ -f "$base/created" ]; then
  printf '%s\n' '[{"name":"example"}]'
else
  printf '%s\n' '[]'
fi
;;
  env)
[ "$2" = create ] || exit 1
: > "$base/created"
printf '%s\n' 'created'
;;
  run) printf '%s\n' 'started' ;;
  *) exit 1 ;;
esac
"#,
    )
    .unwrap();
    std::fs::set_permissions(&executable, std::fs::Permissions::from_mode(0o755)).unwrap();
    let restore = RestorePath(std::env::var_os("PATH"));
    let path = std::env::join_paths(std::iter::once(fixture.base.clone()).chain(
        std::env::split_paths(restore.0.as_deref().unwrap_or_default()),
    ))
    .unwrap();
    crate::sbx::test_env::set_var("PATH", path);

    let created = launch_template(&fixture.root, &saved.id, None, None, &mut |_| {}).unwrap();
    assert!(!created.resumed);
    assert!(
        created
            .summary
            .contains("Created and started sandbox example")
    );
    let resumed = launch_template(&fixture.root, &saved.id, None, None, &mut |_| {}).unwrap();
    assert!(resumed.resumed);
    assert!(resumed.summary.contains("Started existing sandbox example"));
    let commands = std::fs::read_to_string(fixture.base.join("commands")).unwrap();
    let commands: Vec<_> = commands.lines().collect();
    assert_eq!(commands.len(), 7, "{commands:?}");
    assert_eq!(commands[0], "ls --json");
    assert!(commands[1].starts_with("env create --force --name example "));
    assert_eq!(commands[2], "ls --json");
    assert_eq!(commands[3], "run --detach --name example");
    assert_eq!(commands[4], "ls --json");
    assert_eq!(commands[5], "ls --json");
    assert_eq!(commands[6], "run --detach --name example");
    assert_eq!(std::fs::read_to_string(saved.path).unwrap(), saved.content);
}

#[test]
fn trusted_sources_merge_and_reject_managed_policy() {
    let untrusted = r#"{"source":"override","value":"[\"docker.io/\",\"ghcr.io/trusted/\"]"}"#;
    let error = ensure_source_trusted_with("team/kits", &mut |_| Ok(untrusted.into())).unwrap_err();
    assert!(error.contains("not a trusted provider"));
    assert!(error.contains("Settings"));
    ensure_source_trusted_with("team/kits", &mut |_| {
        Ok(
            r#"{"source":"override","value":["github.com/team/kits","github.com/team/kits.git"]}"#
                .into(),
        )
    })
    .unwrap();
    assert_eq!(
        trusted_sources_with(&mut |_| Ok(untrusted.into())).unwrap(),
        ["docker.io/", "ghcr.io/trusted/"]
    );

    let mut calls = Vec::new();
    trust_source_with("team/kits", &mut |args| {
        calls.push(args.iter().map(|a| a.to_string()).collect::<Vec<_>>());
        Ok(match calls.len() {
            1 => untrusted.into(),
            2 => String::new(),
            _ => r#"{"source":"override","value":["docker.io/","ghcr.io/trusted/","github.com/team/kits","github.com/team/kits.git"]}"#.into(),
        })
    })
    .unwrap();
    let prefixes: Vec<String> = serde_json::from_str(&calls[1][3]).unwrap();
    assert_eq!(
        prefixes,
        [
            "docker.io/",
            "ghcr.io/trusted/",
            "github.com/team/kits",
            "github.com/team/kits.git"
        ]
    );

    assert!(
        trust_source_with("team/kits", &mut |_| Ok(
            r#"{"source":"envvar","value":["docker.io/"]}"#.into()
        ))
        .unwrap_err()
        .contains("administrator")
    );
    for flag in ["managed", "locked", "read_only"] {
        let error = trust_source_with("team/kits", &mut |args| {
            assert_eq!(args[1], "get");
            Ok(format!(
                r#"{{"source":"override","value":[],"{flag}":true}}"#
            ))
        })
        .unwrap_err();
        assert!(error.contains("administrator"));
    }
    assert!(!prefix_matches(
        "github.com/team/kits",
        "github.com/team/kits-evil"
    ));
}

/// The Create wizard mirrors the launch trust rule in TypeScript to suggest trust. Both test suites assert the same cases so the two implementations cannot drift apart.
#[test]
fn source_policy_agrees_with_the_shared_contract_cases() {
    #[derive(serde::Deserialize)]
    struct Case {
        case: String,
        repository: String,
        prefixes: Vec<String>,
        trusted: bool,
    }

    let cases: Vec<Case> = serde_json::from_str(include_str!(
        "../../../src/common/lib/providerTrustCases.json"
    ))
    .unwrap();
    assert!(!cases.is_empty());
    for case in cases {
        let policy =
            serde_json::json!({ "source": "override", "value": case.prefixes }).to_string();
        let result = ensure_source_trusted_with(&case.repository, &mut |_| Ok(policy.clone()));
        assert_eq!(result.is_ok(), case.trusted, "{}", case.case);
    }
}

#[test]
fn launch_checks_trusted_sources_instead_of_provider_enablement() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    request.agent = kit("custom", "agent", 2, "hub");
    request.agent.source = "git+https://github.com/team/kits.git#ref=abc&dir=custom".into();
    let saved = save_template(&fixture.root, request).unwrap();

    let mut runtime = MockRuntime::default();
    let error = launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap_err();
    assert!(
        error.contains("github.com/team/kits is not a trusted provider"),
        "{error}"
    );
    assert_eq!(
        runtime.calls,
        [
            vec!["exists", "example"],
            vec!["settings", "get", "kit.allowedSources", "--json"],
        ]
    );

    let mut runtime = MockRuntime {
        trusted: vec![
            "github.com/team/kits".into(),
            "github.com/team/kits.git".into(),
        ],
        ..Default::default()
    };
    let result = launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    assert!(!result.resumed);
    assert!(
        result
            .summary
            .contains("Created and started sandbox example")
    );
}

#[test]
fn canonicalized_paths_simplify_windows_verbatim_prefixes() {
    // Windows file pickers and std::fs::canonicalize produce verbatim paths like \\?\C:\Users\name, which the sbx CLI rejects. Saving and launching must convert them back to ordinary paths.
    let fixture = Fixture::new();
    let canonical = super::validation::canonicalize(&fixture.workspace).unwrap();
    assert!(!canonical.to_string_lossy().contains(r"\\?\"));
    assert!(canonical.is_dir());
    // A saved template's recorded workspace uses the simplified form too.
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    assert!(
        !saved.workspace.contains(r"\\?\"),
        "workspace was recorded verbatim: {}",
        saved.workspace
    );
    // Picker results are stripped even when the OS dialog returns verbatim paths directly.
    let stripped = super::validation::strip_verbatim(std::path::Path::new(r"\\?\C:\Users\nikol"));
    assert_eq!(stripped, std::path::Path::new(r"C:\Users\nikol"));
    // Ordinary paths pass through unchanged.
    assert_eq!(
        super::validation::strip_verbatim(&fixture.workspace),
        fixture.workspace
    );
}

#[test]
fn mountless_templates_save_launch_and_stay_isolated() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    // An empty workspace opts out of host mounts entirely.
    request.workspace = "".into();
    let saved = save_template(&fixture.root, request).unwrap();
    assert_eq!(saved.workspace, "");
    let environment: Environment = serde_yaml_ng::from_str(&saved.content).unwrap();
    assert!(environment.workspace.is_none());
    assert!(!saved.content.contains("workspace"));

    let mut runtime = MockRuntime::default();
    let result = launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    assert!(!result.resumed);
    assert!(
        result
            .summary
            .contains("Created and started sandbox example")
    );
    let launch: Environment =
        serde_yaml_ng::from_str(&std::fs::read_to_string(&runtime.calls[1][5]).unwrap()).unwrap();
    // The launch file stays mountless: no workspace field is written.
    assert!(launch.workspace.is_none());
    assert!(
        !std::fs::read_to_string(&runtime.calls[1][5])
            .unwrap()
            .contains("workspace")
    );
    // The saved template is never mutated.
    assert_eq!(std::fs::read_to_string(saved.path).unwrap(), saved.content);
}

#[test]
fn mountless_launch_rejects_a_workspace_override() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    request.workspace = "".into();
    let saved = save_template(&fixture.root, request).unwrap();
    let override_path = path_string(&fixture.workspace).unwrap();
    let mut runtime = MockRuntime::default();
    // Isolation is the recorded configuration, so there is no mount slot to fill; failing keeps the caller from believing its files land in a folder the sandbox never mounts.
    let error = launch_with(
        &fixture.root,
        &saved.id,
        Some("second".into()),
        Some(override_path.clone()),
        &mut runtime,
        &mut |_| {},
    )
    .unwrap_err();
    assert!(error.contains("no primary workspace"), "{error}");
    assert!(error.contains(&override_path), "{error}");
    assert!(
        !runtime
            .calls
            .iter()
            .any(|call| call.first().map(String::as_str) == Some("env")),
        "{:?}",
        runtime.calls
    );

    // An empty override is how the launch pane asks for a mountless launch, so it must still work.
    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &saved.id,
        Some("third".into()),
        Some(String::new()),
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    let launch: Environment =
        serde_yaml_ng::from_str(&std::fs::read_to_string(&runtime.calls[1][5]).unwrap()).unwrap();
    assert!(launch.workspace.is_none());
    assert_eq!(launch.name, "third");
}

#[test]
fn mountless_local_file_launch_rejects_a_workspace_override() {
    let fixture = Fixture::new();
    let project = fixture.base.join("isolated");
    std::fs::create_dir_all(&project).unwrap();
    let env_file = project.join("sbxenv.yaml");
    std::fs::write(&env_file, "schemaVersion: 1\nagent: shell\n").unwrap();
    let added = add_local_template(&fixture.root, &path_string(&env_file).unwrap()).unwrap();
    assert!(added.workspace.is_empty());
    let override_path = path_string(&fixture.base.join("alt")).unwrap();
    let mut runtime = MockRuntime::default();
    // A local file without a workspace can only be mounted by editing it, so an override must not quietly launch the original file unchanged.
    let error = launch_with(
        &fixture.root,
        &added.id,
        Some("local-override".into()),
        Some(override_path.clone()),
        &mut runtime,
        &mut |_| {},
    )
    .unwrap_err();
    assert!(error.contains("no primary workspace"), "{error}");
    assert!(error.contains(&override_path), "{error}");
    assert_eq!(
        std::fs::read_to_string(&env_file).unwrap(),
        "schemaVersion: 1\nagent: shell\n"
    );
}

#[test]
fn mountless_launch_of_workspace_template_drops_the_mount_when_requested() {
    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    let mut runtime = MockRuntime::default();
    // An explicit empty override opts out of the saved workspace mount.
    launch_with(
        &fixture.root,
        &saved.id,
        None,
        Some(String::new()),
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    let launch: Environment =
        serde_yaml_ng::from_str(&std::fs::read_to_string(&runtime.calls[1][5]).unwrap()).unwrap();
    assert!(launch.workspace.is_none());
    // The saved template keeps its workspace.
    assert_eq!(std::fs::read_to_string(saved.path).unwrap(), saved.content);
}

#[test]
fn extra_only_managed_template_launch_is_rejected_unless_mountless() {
    let fixture = Fixture::new();
    let shared = fixture.base.join("shared");
    std::fs::create_dir(&shared).unwrap();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    // A managed template saved by an older build can still carry the shape.
    let extra_only = format!(
        "schemaVersion: '1'\nname: legacy\nagent: claude\nadditionalWorkspaces:\n  - path: {}\n",
        path_string(&shared).unwrap()
    );
    std::fs::write(&saved.path, &extra_only).unwrap();

    // The default launch keeps its mounts, which sbx refuses, so Sandy fails before creating a sandbox or authorizing any source.
    let mut runtime = MockRuntime::default();
    let error = launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap_err();
    assert!(error.contains("requires a main workspace"), "{error}");
    assert!(runtime.calls.iter().all(|call| call[0] == "exists"));
    assert_eq!(std::fs::read_to_string(&saved.path).unwrap(), extra_only);

    // A workspace override cannot add a primary either: the generated launch file would still omit `workspace:`.
    let mut runtime = MockRuntime::default();
    let error = launch_with(
        &fixture.root,
        &saved.id,
        None,
        Some(path_string(&fixture.workspace).unwrap()),
        &mut runtime,
        &mut |_| {},
    )
    .unwrap_err();
    assert!(error.contains("requires a main workspace"), "{error}");
    assert!(runtime.calls.iter().all(|call| call[0] == "exists"));

    // The explicit mountless override still launches and drops the extras.
    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &saved.id,
        None,
        Some(String::new()),
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    let launch: Environment =
        serde_yaml_ng::from_str(&std::fs::read_to_string(&runtime.calls[1][5]).unwrap()).unwrap();
    assert!(launch.workspace.is_none());
    assert!(launch.additional_workspaces.is_empty());

    // Resuming an existing sandbox never re-reads the environment.
    let mut runtime = MockRuntime {
        existing: true,
        ..MockRuntime::default()
    };
    launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    assert!(runtime.calls.iter().any(|call| call[0] == "run"));
    assert!(!runtime.calls.iter().any(|call| call[0] == "env"));
}

#[test]
fn blank_primary_workspaces_do_not_satisfy_additional_workspaces() {
    let fixture = Fixture::new();
    let shared = fixture.base.join("shared");
    std::fs::create_dir(&shared).unwrap();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    for primary in [
        "workspace: ''\n",
        "workspace: '   '\n",
        "workspace: null\n",
        "workspace: {path: ''}\n",
    ] {
        let content = format!(
            "schemaVersion: '1'\nname: legacy\nagent: claude\n{primary}additionalWorkspaces:\n  - path: {}\n",
            path_string(&shared).unwrap()
        );
        std::fs::write(&saved.path, &content).unwrap();
        let mut runtime = MockRuntime::default();
        let error = launch_with(
            &fixture.root,
            &saved.id,
            None,
            None,
            &mut runtime,
            &mut |_| {},
        )
        .unwrap_err();
        assert!(
            error.contains("requires a main workspace"),
            "{primary:?}: {error}"
        );
        assert!(runtime.calls.iter().all(|call| call[0] == "exists"));
    }
}

#[test]
fn extra_only_templates_cannot_be_saved_or_updated() {
    let fixture = Fixture::new();
    let shared = fixture.base.join("shared");
    std::fs::create_dir(&shared).unwrap();
    let mount = WorkspaceMount {
        path: path_string(&shared).unwrap(),
        target: None,
        read_only: true,
    };

    for blank in ["", "   "] {
        let mut request = fixture.request();
        request.workspace = blank.into();
        request.additional_workspaces = vec![mount.clone()];
        let error = save_template(&fixture.root, request).unwrap_err();
        assert!(error.contains("requires a main workspace"), "{error}");
    }
    assert!(list_templates(&fixture.root).unwrap().is_empty());

    // Updating an existing template to the extra-only shape is refused and leaves the saved file untouched.
    let mut request = fixture.request();
    request.additional_workspaces = vec![mount.clone()];
    let saved = save_template(&fixture.root, request).unwrap();
    let update = UpdateTemplateRequest {
        name: saved.name.clone(),
        workspace: String::new(),
        workspace_clone: false,
        additional_workspaces: vec![mount],
        agent: saved_agent(),
        mixins: vec![],
        arguments: BTreeMap::new(),
        mcp_servers: vec![],
    };
    let error = update_template(&fixture.root, &saved.id, update).unwrap_err();
    assert!(error.contains("requires a main workspace"), "{error}");
    assert_eq!(std::fs::read_to_string(&saved.path).unwrap(), saved.content);
}

#[test]
fn mounts_only_without_a_primary_workspace_still_launches() {
    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    let content = format!(
        "schemaVersion: '1'\nname: legacy\nagent: claude\nmounts:\n  /cache: {}\n",
        path_string(&fixture.workspace).unwrap()
    );
    std::fs::write(&saved.path, &content).unwrap();
    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    let launch: Environment =
        serde_yaml_ng::from_str(&std::fs::read_to_string(&runtime.calls[1][5]).unwrap()).unwrap();
    assert!(launch.workspace.is_none());
    assert_eq!(launch.mounts.len(), 1);

    // Kit mounts alone do not give the template a primary workspace to redirect, so an override is refused rather than silently ignored.
    let override_path = path_string(&fixture.workspace).unwrap();
    let mut runtime = MockRuntime::default();
    let error = launch_with(
        &fixture.root,
        &saved.id,
        None,
        Some(override_path.clone()),
        &mut runtime,
        &mut |_| {},
    )
    .unwrap_err();
    assert!(error.contains("no primary workspace"), "{error}");
    assert!(error.contains(&override_path), "{error}");
    assert!(runtime.calls.iter().all(|call| call[0] == "exists"));
}

#[test]
fn extra_only_linked_file_is_rejected_before_spawning_unless_mountless() {
    let fixture = Fixture::new();
    let shared = fixture.base.join("shared");
    std::fs::create_dir(&shared).unwrap();
    let path = fixture.base.join("extra-only.yaml");
    let content = format!(
        "schemaVersion: '1'\nagent: shell\nadditionalWorkspaces:\n  - path: {}\n",
        path_string(&shared).unwrap()
    );
    std::fs::write(&path, &content).unwrap();
    // Linking stays permissive: the file may still be edited into a valid shape, and a mountless launch is a supported workaround.
    let saved = add_local_template(&fixture.root, &path_string(&path).unwrap()).unwrap();

    let mut runtime = MockRuntime::default();
    let error = launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap_err();
    assert!(error.contains("requires a main workspace"), "{error}");
    assert!(runtime.calls.iter().all(|call| call[0] == "exists"));

    // An override cannot repair a file without a primary, so it is rejected too rather than handing sbx a file it will refuse.
    let mut runtime = MockRuntime::default();
    let error = launch_with(
        &fixture.root,
        &saved.id,
        None,
        Some(path_string(&fixture.workspace).unwrap()),
        &mut runtime,
        &mut |_| {},
    )
    .unwrap_err();
    assert!(error.contains("requires a main workspace"), "{error}");
    assert!(runtime.calls.iter().all(|call| call[0] == "exists"));

    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &saved.id,
        None,
        Some(String::new()),
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    let snapshot: Environment =
        serde_yaml_ng::from_str(&std::fs::read_to_string(&runtime.calls[1][5]).unwrap()).unwrap();
    assert!(snapshot.workspace.is_none());
    assert!(snapshot.additional_workspaces.is_empty());
    assert_eq!(std::fs::read_to_string(&path).unwrap(), content);
}

#[test]
fn workspace_clone_and_additional_workspaces_round_trip_and_validate() {
    let fixture = Fixture::new();
    let shared = fixture.base.join("shared-libs");
    let docs = fixture.base.join("docs");
    std::fs::create_dir(&shared).unwrap();
    std::fs::create_dir(&docs).unwrap();

    // Additional workspaces need a main workspace: sbx refuses the file otherwise, so the save is rejected with an actionable message.
    let mut no_main = fixture.request();
    no_main.workspace = String::new();
    no_main.additional_workspaces.push(WorkspaceMount {
        path: path_string(&shared).unwrap(),
        target: Some("/workspace/libs".into()),
        read_only: true,
    });
    let error = save_template(&fixture.root, no_main).unwrap_err();
    assert!(error.contains("requires a main workspace"), "{error}");

    // Invalid container targets (relative or with ':') are rejected.
    let mut bad_target = fixture.request();
    bad_target.additional_workspaces.push(WorkspaceMount {
        path: path_string(&shared).unwrap(),
        target: Some("relative/libs".into()),
        read_only: false,
    });
    assert!(
        save_template(&fixture.root, bad_target)
            .unwrap_err()
            .contains("absolute container path")
    );

    // Saving inside an additional workspace is refused just like the main workspace.
    let mut inside_extra = fixture.request();
    inside_extra.additional_workspaces.push(WorkspaceMount {
        path: path_string(&shared).unwrap(),
        target: None,
        read_only: true,
    });
    inside_extra.save_path = Some(path_string(&shared.join("sbxenv.yaml")).unwrap());
    assert!(
        save_template(&fixture.root, inside_extra)
            .unwrap_err()
            .contains("outside")
    );

    // Valid clone + additional workspaces persist, parse back, and survive edit/launch.
    let mut request = fixture.request();
    request.workspace_clone = true;
    request.additional_workspaces = vec![
        WorkspaceMount {
            path: path_string(&shared).unwrap(),
            target: Some("/workspace/libs".into()),
            read_only: true,
        },
        WorkspaceMount {
            path: path_string(&docs).unwrap(),
            target: None,
            read_only: false,
        },
    ];
    let saved = save_template(&fixture.root, request).unwrap();
    assert!(saved.workspace_clone);
    assert_eq!(saved.additional_workspaces.len(), 2);
    assert_eq!(
        saved.additional_workspaces[0].target.as_deref(),
        Some("/workspace/libs")
    );
    assert!(saved.additional_workspaces[0].read_only);
    assert!(saved.additional_workspaces[1].target.is_none());
    assert!(!saved.additional_workspaces[1].read_only);

    let environment: Environment = serde_yaml_ng::from_str(&saved.content).unwrap();
    assert!(environment.workspace.as_ref().unwrap().is_clone());
    assert_eq!(environment.additional_workspaces.len(), 2);
    assert_eq!(
        environment.additional_workspaces[0]
            .target_path()
            .as_deref(),
        Some("/workspace/libs")
    );
    assert!(environment.additional_workspaces[0].read_only);

    let details = read_template_details(&fixture.root, &saved.id).unwrap();
    assert!(details.template.workspace_clone);
    assert_eq!(details.template.additional_workspaces.len(), 2);

    // Mountless launch drops both workspace and additionalWorkspaces cleanly.
    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &saved.id,
        None,
        Some(String::new()),
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    let launch: Environment =
        serde_yaml_ng::from_str(&std::fs::read_to_string(&runtime.calls[1][5]).unwrap()).unwrap();
    assert!(launch.workspace.is_none());
    assert!(launch.additional_workspaces.is_empty());
}

#[test]
fn local_template_file_preserves_relative_paths_without_editing_and_removes_without_deleting() {
    let fixture = Fixture::new();
    let project = fixture.base.join("my-project");
    let app_dir = project.join("app");
    let docs_dir = project.join("docs");
    let local_kit = project.join("kits").join("node");
    let alt_ws = fixture.base.join("alt-workspace");
    std::fs::create_dir_all(&app_dir).unwrap();
    std::fs::create_dir_all(&docs_dir).unwrap();
    std::fs::create_dir_all(&local_kit).unwrap();
    std::fs::create_dir_all(&alt_ws).unwrap();

    let env_file = project.join("sbxenv.yaml");
    let original_yaml = "\
schemaVersion: 1
agent: shell
workspace:
  path: ./app
  clone: true
additionalWorkspaces:
  - path: ./docs
    readOnly: true
kits:
  - ./kits/node
";
    std::fs::write(&env_file, original_yaml).unwrap();

    let added = add_local_template(&fixture.root, &path_string(&env_file).unwrap()).unwrap();
    assert_eq!(added.source, TemplateSource::LocalFile);
    assert_eq!(added.name, "shell-my-project");
    assert_eq!(added.agent, "shell");
    assert_eq!(added.workspace, "./app");
    assert!(added.workspace_clone);
    assert_eq!(added.additional_workspaces.len(), 1);
    assert_eq!(added.additional_workspaces[0].path, "./docs");
    assert_eq!(added.kit_version, None);

    // Duplicate registration is rejected.
    let duplicate_err =
        add_local_template(&fixture.root, &path_string(&env_file).unwrap()).unwrap_err();
    assert!(duplicate_err.contains("already"), "{duplicate_err}");

    // Linked local files cannot be opened for editing or overwritten by update_template.
    assert!(read_template_details(&fixture.root, &added.id).is_err());

    // Default launch passes the original file directly so sbx resolves every relative path against its directory without touching the file.
    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &added.id,
        Some("custom-run".into()),
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    assert_eq!(
        runtime.calls[1],
        vec![
            "env",
            "create",
            "--force",
            "--name",
            "custom-run",
            &added.path,
        ]
    );
    assert_eq!(std::fs::read_to_string(&env_file).unwrap(), original_yaml);

    // Overriding the workspace passes the original file plus a minimal overlay file so relative kits/additionalWorkspaces stay relative to the original.
    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &added.id,
        Some("override-run".into()),
        Some(path_string(&alt_ws).unwrap()),
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    assert_eq!(runtime.calls[1].len(), 7);
    assert_eq!(runtime.calls[1][5], added.path);
    let overlay_yaml: serde_yaml_ng::Value =
        serde_yaml_ng::from_str(&std::fs::read_to_string(&runtime.calls[1][6]).unwrap()).unwrap();
    assert_eq!(
        overlay_yaml["workspace"]["path"],
        path_string(&alt_ws).unwrap()
    );
    assert_eq!(overlay_yaml["workspace"]["clone"], true);
    assert_eq!(std::fs::read_to_string(&env_file).unwrap(), original_yaml);

    // Explicit mountless launch drops mounts into a snapshot with relative kits resolved against the original file's directory, never editing the file.
    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &added.id,
        Some("mountless-run".into()),
        Some(String::new()),
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    assert_eq!(runtime.calls[1].len(), 6);
    assert_ne!(runtime.calls[1][5], added.path);
    let snapshot: Environment =
        serde_yaml_ng::from_str(&std::fs::read_to_string(&runtime.calls[1][5]).unwrap()).unwrap();
    assert!(snapshot.workspace.is_none());
    assert!(snapshot.additional_workspaces.is_empty());
    assert_eq!(snapshot.kits[0].source(), path_string(&local_kit).unwrap());
    assert_eq!(std::fs::read_to_string(&env_file).unwrap(), original_yaml);

    // Removing the local template removes only the library record, never the file.
    delete_template(&fixture.root, &added.id).unwrap();
    assert!(env_file.exists());
    assert_eq!(std::fs::read_to_string(&env_file).unwrap(), original_yaml);
    assert!(list_templates(&fixture.root).unwrap().is_empty());
}

/// Windows Notepad and PowerShell 5.1 write a UTF-8 BOM. `sbx` accepts those files, so every Sandy path that reads, lists, or launches them must too.
#[test]
fn local_environment_file_with_a_stream_bom_is_listed_and_launchable() {
    let fixture = Fixture::new();
    let project = fixture.base.join("bom-project");
    let app_dir = project.join("app");
    let docs_dir = project.join("docs");
    let alt_ws = fixture.base.join("bom-alt-workspace");
    std::fs::create_dir_all(&app_dir).unwrap();
    std::fs::create_dir_all(&docs_dir).unwrap();
    std::fs::create_dir_all(&alt_ws).unwrap();

    let env_file = project.join("sbxenv.yaml");
    let original = "\u{feff}schemaVersion: 1\nagent: shell\nworkspace:\n  path: ./app\n  clone: true\nadditionalWorkspaces:\n  - path: ./docs\n    readOnly: true\n";
    std::fs::write(&env_file, original).unwrap();

    let added = add_local_template(&fixture.root, &path_string(&env_file).unwrap()).unwrap();
    assert_eq!(added.agent, "shell");
    assert!(added.workspace_clone);
    // The stored content stays byte-for-byte as authored; only parsing strips.
    assert_eq!(added.content, original);

    let listed = list_templates(&fixture.root).unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, added.id);
    assert_eq!(listed[0].content, original);
    assert!(template_warnings(&fixture.root).unwrap().is_empty());

    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &added.id,
        Some("bom-run".into()),
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    assert_eq!(
        runtime.calls[1],
        vec!["env", "create", "--force", "--name", "bom-run", &added.path,]
    );
    assert_eq!(std::fs::read_to_string(&env_file).unwrap(), original);

    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &added.id,
        Some("bom-override".into()),
        Some(path_string(&alt_ws).unwrap()),
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    assert_eq!(runtime.calls[1].len(), 7);
    assert_eq!(runtime.calls[1][5], added.path);
    let overlay: serde_yaml_ng::Value =
        serde_yaml_ng::from_str(&std::fs::read_to_string(&runtime.calls[1][6]).unwrap()).unwrap();
    assert_eq!(overlay["workspace"]["path"], path_string(&alt_ws).unwrap());

    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &added.id,
        Some("bom-mountless".into()),
        Some(String::new()),
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    let snapshot = std::fs::read_to_string(&runtime.calls[1][5]).unwrap();
    assert!(!snapshot.starts_with('\u{feff}'));
    let parsed = Environment::from_yaml(&snapshot).unwrap();
    assert!(parsed.workspace.is_none());
    assert!(parsed.additional_workspaces.is_empty());
    assert_eq!(std::fs::read_to_string(&env_file).unwrap(), original);
}

#[test]
fn managed_template_with_a_stream_bom_lists_reads_and_launches() {
    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    assert!(saved.wizard_editable);
    let with_bom = format!("\u{feff}{}", saved.content);
    std::fs::write(&saved.path, &with_bom).unwrap();

    let listed = list_templates(&fixture.root).unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].content, with_bom);
    assert!(template_warnings(&fixture.root).unwrap().is_empty());
    // The wizard stays available: the BOM is a stream signature, not a setting that makes the YAML custom.
    assert!(listed[0].wizard_editable);

    let details = read_template_details(&fixture.root, &saved.id).unwrap();
    assert_eq!(details.template.name, saved.name);
    assert_eq!(details.template.agent, saved.agent);

    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &saved.id,
        Some("bom-managed".into()),
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    let snapshot = std::fs::read_to_string(&runtime.calls[1][5]).unwrap();
    assert!(!snapshot.starts_with('\u{feff}'));
    let parsed = Environment::from_yaml(&snapshot).unwrap();
    assert_eq!(parsed.name, "bom-managed");
    assert_eq!(parsed.agent_name(), saved.agent);
}

#[test]
fn update_template_yaml_accepts_a_stream_bom_and_keeps_the_raw_content_token() {
    let fixture = Fixture::new();
    let project = fixture.base.join("bom-edit");
    std::fs::create_dir_all(&project).unwrap();
    let env_file = project.join("sbxenv.yaml");
    let original = "\u{feff}schemaVersion: \"1\"\nagent: shell\n";
    std::fs::write(&env_file, original).unwrap();

    let added = add_local_template(&fixture.root, &path_string(&env_file).unwrap()).unwrap();
    assert_eq!(added.content, original);

    let edited = "\u{feff}schemaVersion: \"1\"\nname: bom-edited\nagent: claude\n";
    let updated = update_template_yaml(&fixture.root, &added.id, edited, &added.content).unwrap();
    assert_eq!(updated.name, "bom-edited");
    assert_eq!(updated.agent, "claude");
    // Saving does not silently rewrite the file without its BOM.
    assert_eq!(std::fs::read_to_string(&env_file).unwrap(), edited);

    // The concurrency token is the raw on-disk text, so a BOM-stripped token is stale even though it parses to the same environment.
    let stale = update_template_yaml(
        &fixture.root,
        &added.id,
        edited,
        edited.trim_start_matches('\u{feff}'),
    )
    .unwrap_err();
    assert!(stale.contains("changed on disk"), "{stale}");
    assert_eq!(std::fs::read_to_string(&env_file).unwrap(), edited);
}

#[test]
fn managed_template_with_local_kit_launches_without_remote_trust_check() {
    let fixture = Fixture::new();
    let local_kit_dir = fixture.base.join("local-mixin");
    std::fs::create_dir_all(&local_kit_dir).unwrap();
    let local_kit = KitOption {
        id: format!("local:{}", path_string(&local_kit_dir).unwrap()),
        name: "local-mixin".into(),
        display_name: Some("Local Mixin".into()),
        description: "Local kit".into(),
        source: path_string(&local_kit_dir).unwrap(),
        schema_version: 3,
        kind: "mixin".into(),
        provider_id: "local-provider".into(),
        required_agent: None,
        reference: None,
        arguments: vec![],
        credentials: vec![],
    };
    let mut request = fixture.request();
    request.agent = kit("shell", "workload", 3, "builtin");
    request.mixins = vec![local_kit];
    request.arguments.clear();

    let saved = save_template(&fixture.root, request).unwrap();
    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    // No settings_get kit.allowedSources call was needed for the local kit.
    assert!(
        !runtime
            .calls
            .iter()
            .any(|call| call.first().map(String::as_str) == Some("settings")),
        "{:?}",
        runtime.calls
    );
    assert_eq!(runtime.calls[1][0], "env");

    // Removing the local kit folder fails launch with a clear error.
    std::fs::remove_dir_all(&local_kit_dir).unwrap();
    let mut runtime = MockRuntime::default();
    let error = launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap_err();
    assert!(error.contains("Local kit"), "{error}");
}

#[test]
fn update_template_yaml_preserves_wizard_metadata_when_kits_match_and_allows_custom_sections() {
    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    let edited = format!(
        "{}\nenv:\n  NODE_ENV: test\nports:\n  - sandbox: 3000\n    host: 3000\nlifecycle:\n  postCreate:\n    - command: ./scripts/seed.sh\n      timeout: 90s\n",
        saved.content.trim_end()
    );

    let updated = update_template_yaml(&fixture.root, &saved.id, &edited, &saved.content).unwrap();
    assert_eq!(updated.id, saved.id);
    assert_eq!(updated.path, saved.path);
    assert_eq!(updated.kit_version, Some(3));
    assert_eq!(std::fs::read_to_string(&saved.path).unwrap(), edited);

    assert!(!updated.wizard_editable);
    assert!(read_template_details(&fixture.root, &saved.id).is_err());
    let rename = UpdateTemplateRequest {
        name: "renamed".into(),
        workspace: saved.workspace.clone(),
        workspace_clone: false,
        additional_workspaces: vec![],
        agent: saved_agent(),
        mixins: vec![],
        arguments: BTreeMap::new(),
        mcp_servers: vec![],
    };
    assert!(update_template(&fixture.root, &saved.id, rename).is_err());
    assert_eq!(std::fs::read_to_string(&saved.path).unwrap(), edited);

    // Changing kits directly in YAML clears stale wizard metadata while keeping the managed template launchable.
    let customized = format!(
        "schemaVersion: \"1\"\nname: custom-env\nagent: codex\nworkspace: {}\nkits:\n  - docker.io/sbx/playwright:1.61.1\n",
        saved.workspace
    );
    let updated_custom =
        update_template_yaml(&fixture.root, &saved.id, &customized, &edited).unwrap();
    assert_eq!(updated_custom.name, "custom-env");
    assert_eq!(updated_custom.agent, "codex");
    assert_eq!(updated_custom.kit_version, None);
    assert!(read_template_details(&fixture.root, &saved.id).is_err());

    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    assert_eq!(runtime.calls[1][0], "env");
}

#[test]
fn update_template_yaml_edits_local_file_and_rejects_invalid_or_symlinked_files() {
    let fixture = Fixture::new();
    let project = fixture.base.join("local-yaml-edit");
    std::fs::create_dir_all(&project).unwrap();
    let env_file = project.join("sbxenv.yaml");
    std::fs::write(&env_file, "schemaVersion: \"1\"\nagent: shell\n").unwrap();

    let added = add_local_template(&fixture.root, &path_string(&env_file).unwrap()).unwrap();
    let updated_yaml =
        "schemaVersion: \"1\"\nname: local-edited\nagent: claude\nenv:\n  FOO: bar\n";
    let updated =
        update_template_yaml(&fixture.root, &added.id, updated_yaml, &added.content).unwrap();
    assert_eq!(updated.source, TemplateSource::LocalFile);
    assert_eq!(updated.name, "local-edited");
    assert_eq!(updated.agent, "claude");
    assert_eq!(std::fs::read_to_string(&env_file).unwrap(), updated_yaml);

    std::fs::write(&env_file, &added.content).unwrap();
    let conflict =
        update_template_yaml(&fixture.root, &added.id, updated_yaml, updated_yaml).unwrap_err();
    assert!(conflict.contains("changed on disk"));
    assert_eq!(std::fs::read_to_string(&env_file).unwrap(), added.content);
    assert!(
        update_template_yaml(&fixture.root, &added.id, "invalid: [yaml", &added.content).is_err()
    );
    assert!(
        update_template_yaml(
            &fixture.root,
            &added.id,
            "schemaVersion: \"2\"\nagent: claude\n",
            &added.content
        )
        .is_err()
    );
    assert!(
        update_template_yaml(
            &fixture.root,
            &added.id,
            "schemaVersion: \"1\"\n",
            &added.content
        )
        .is_err()
    );

    // Rejects a symlinked template file without following it.
    #[cfg(unix)]
    {
        let target = fixture.base.join("outside.yaml");
        std::fs::write(&target, "schemaVersion: \"1\"\nagent: shell\n").unwrap();
        std::fs::remove_file(&env_file).unwrap();
        std::os::unix::fs::symlink(&target, &env_file).unwrap();
        let err = update_template_yaml(&fixture.root, &added.id, updated_yaml, &added.content)
            .unwrap_err();
        assert!(err.contains("symlink"), "{err}");
        assert_eq!(
            std::fs::read_to_string(&target).unwrap(),
            "schemaVersion: \"1\"\nagent: shell\n"
        );
    }
}

#[test]
fn managed_snapshots_resolve_template_paths_and_drop_all_mounts_on_request() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    request.save_path = Some(path_string(&fixture.base.join("env.yaml")).unwrap());
    let saved = save_template(&fixture.root, request).unwrap();
    let unnamed = "schemaVersion: '1'\nagent: claude\nworkspace: ./workspace\n";
    let updated = update_template_yaml(&fixture.root, &saved.id, unnamed, &saved.content).unwrap();
    assert_eq!(updated.kit_version, Some(3));
    let mut runtime = MockRuntime::default();
    launch_with(
        &fixture.root,
        &saved.id,
        None,
        None,
        &mut runtime,
        &mut |_| {},
    )
    .unwrap();
    assert_eq!(runtime.calls[1][4], updated.name);
    for folder in ["shared", "cache", "kit"] {
        std::fs::create_dir(fixture.base.join(folder)).unwrap();
    }
    let custom = [unnamed, "kits: [./kit]\nadditionalWorkspaces:\n  - path: ${{ env.fileDir }}/shared\nmounts:\n  /cache: ./cache\nenv:\n  PROJECT: ${{ env.projectDir }}\n"].concat();
    let updated = update_template_yaml(&fixture.root, &saved.id, &custom, unnamed).unwrap();
    assert_eq!(updated.kit_mounts, ["./cache"]);
    for mountless in [false, true] {
        let mut runtime = MockRuntime::default();
        launch_with(
            &fixture.root,
            &saved.id,
            None,
            mountless.then(String::new),
            &mut runtime,
            &mut |_| {},
        )
        .unwrap();
        let text = std::fs::read_to_string(&runtime.calls[1][5]).unwrap();
        let snapshot = Environment::from_yaml(&text).unwrap();
        let base = super::validation::canonicalize(&fixture.base).unwrap();
        assert_eq!(Path::new(&snapshot.kits[0].source()), base.join("kit"));
        let doc: serde_yaml_ng::Value = serde_yaml_ng::from_str(&text).unwrap();
        assert_eq!(doc["env"]["PROJECT"], path_string(&base).unwrap());
        if mountless {
            assert!(
                snapshot.workspace.is_none()
                    && snapshot.additional_workspaces.is_empty()
                    && snapshot.mounts.is_empty()
            );
        } else {
            assert_eq!(
                Path::new(&snapshot.workspace.unwrap().path()),
                base.join("workspace")
            );
            assert_eq!(
                Path::new(&snapshot.additional_workspaces[0].host_path()),
                base.join("shared")
            );
            assert_eq!(Path::new(&snapshot.mounts["/cache"]), base.join("cache"));
        }
    }
}

#[test]
fn local_kit_mount_only_uses_original_until_explicit_mountless_launch() {
    let fixture = Fixture::new();
    let path = fixture.base.join("env.yaml");
    let content = "schemaVersion: '1'\nagent: shell\nmounts:\n  /code: ./workspace\n";
    std::fs::write(&path, content).unwrap();
    let saved = add_local_template(&fixture.root, &path_string(&path).unwrap()).unwrap();
    for mountless in [false, true] {
        let mut runtime = MockRuntime::default();
        launch_with(
            &fixture.root,
            &saved.id,
            None,
            mountless.then(String::new),
            &mut runtime,
            &mut |_| {},
        )
        .unwrap();
        let text = std::fs::read_to_string(&runtime.calls[1][5]).unwrap();
        assert_eq!(
            Environment::from_yaml(&text).unwrap().mounts.is_empty(),
            mountless
        );
    }
    assert_eq!(std::fs::read_to_string(path).unwrap(), content);
}

#[test]
fn commit_template_and_library_leaves_file_untouched_when_index_write_fails() {
    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    let original_yaml = std::fs::read_to_string(&saved.path).unwrap();
    let original_records = super::library::records(&fixture.root).unwrap();
    let mut updated_records = original_records.clone();
    updated_records[0].agent = None;
    updated_records[0].mixins.clear();

    let path = Path::new(&saved.path);
    let perms = std::fs::metadata(path).unwrap().permissions();
    let error = super::library::commit_template_and_library(
        path,
        "schemaVersion: \"1\"\nname: changed\nagent: codex\n",
        perms,
        &original_yaml,
        &original_records,
        &updated_records,
        |_| Err("disk full".into()),
        |from, to| std::fs::rename(from, to),
    )
    .unwrap_err();
    assert!(error.contains("disk full"), "{error}");
    assert_eq!(std::fs::read_to_string(path).unwrap(), original_yaml);
    assert_eq!(super::library::records(&fixture.root).unwrap().len(), 1);
    assert!(
        super::library::records(&fixture.root).unwrap()[0]
            .agent
            .is_some()
    );
    // No temporary files remain beside the template.
    let dir_entries: Vec<_> = std::fs::read_dir(path.parent().unwrap())
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    assert_eq!(dir_entries, vec!["sbxenv.yaml"]);
}

#[test]
fn commit_template_and_library_rolls_back_index_when_rename_fails() {
    let fixture = Fixture::new();
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    let original_yaml = std::fs::read_to_string(&saved.path).unwrap();
    let original_records = super::library::records(&fixture.root).unwrap();
    let mut updated_records = original_records.clone();
    updated_records[0].agent = None;
    updated_records[0].mixins.clear();

    let path = Path::new(&saved.path);
    let perms = std::fs::metadata(path).unwrap().permissions();
    let index_path = fixture.root.join("templates.json");
    let error = super::library::commit_template_and_library(
        path,
        "schemaVersion: \"1\"\nname: changed\nagent: codex\n",
        perms,
        &original_yaml,
        &original_records,
        &updated_records,
        |entries| crate::storage::write_json(&index_path, &entries),
        |_, _| {
            Err(std::io::Error::new(
                std::io::ErrorKind::PermissionDenied,
                "rename denied",
            ))
        },
    )
    .unwrap_err();
    assert!(error.contains("rename denied"), "{error}");
    assert_eq!(std::fs::read_to_string(path).unwrap(), original_yaml);
    let after = super::library::records(&fixture.root).unwrap();
    assert_eq!(after.len(), 1);
    assert_eq!(
        after[0].agent.as_ref().map(|a| a.name.as_str()),
        original_records[0].agent.as_ref().map(|a| a.name.as_str())
    );
    // Template remains readable and launchable without drift errors.
    read_template_details(&fixture.root, &saved.id).unwrap();
    let dir_entries: Vec<_> = std::fs::read_dir(path.parent().unwrap())
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    assert_eq!(dir_entries, vec!["sbxenv.yaml"]);
}

#[test]
fn save_template_does_not_leave_empty_library_directories_on_failure() {
    let fixture = Fixture::new();
    let mut request = fixture.request();
    let inside_workspace = fixture.workspace.join("library-root");
    std::fs::create_dir_all(&inside_workspace).unwrap();
    request.save_path = None;
    let err = save_template(&inside_workspace, request).unwrap_err();
    assert!(err.contains("workspace"), "{err}");
    assert!(
        !inside_workspace.join("templates").exists()
            || std::fs::read_dir(inside_workspace.join("templates"))
                .unwrap()
                .next()
                .is_none()
    );
}

#[test]
fn update_template_yaml_on_local_file_does_not_rewrite_templates_index() {
    let fixture = Fixture::new();
    let local_path = fixture.base.join("linked.yaml");
    let initial = "schemaVersion: \"1\"\nname: linked\nagent: shell\n";
    std::fs::write(&local_path, initial).unwrap();
    let added = add_local_template(&fixture.root, &path_string(&local_path).unwrap()).unwrap();
    let index_path = fixture.root.join("templates.json");
    let before = std::fs::read(&index_path).unwrap();

    let updated_yaml = "schemaVersion: \"1\"\nname: linked-renamed\nagent: claude\n";
    let updated = update_template_yaml(&fixture.root, &added.id, updated_yaml, initial).unwrap();
    assert_eq!(updated.name, "linked-renamed");
    assert_eq!(std::fs::read_to_string(&local_path).unwrap(), updated_yaml);
    assert_eq!(std::fs::read(&index_path).unwrap(), before);
    // No hidden dotfiles left beside the user's linked repository file.
    let names: Vec<_> = std::fs::read_dir(&fixture.base)
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .filter(|name| name.starts_with('.'))
        .collect();
    assert!(names.is_empty(), "unexpected dotfiles: {names:?}");
}

#[test]
fn template_yaml_bounds_apply_to_listing_local_add_yaml_edit_and_wizard_save() {
    let fixture = Fixture::new();
    let hostile = "[".repeat(sandy_external::environment::MAX_ENVIRONMENT_FLOW_OPENERS + 1);

    // 1. Linked local file with pathological flow openers is rejected by add_local_template.
    let hostile_path = fixture.base.join("hostile.yaml");
    std::fs::write(&hostile_path, &hostile).unwrap();
    let err = add_local_template(&fixture.root, &path_string(&hostile_path).unwrap()).unwrap_err();
    assert!(err.contains("flow-collection openers"), "{err}");

    // 2. Oversized local file is rejected before loading into memory.
    let oversized_path = fixture.base.join("oversized.yaml");
    let oversized_len = sandy_external::environment::MAX_ENVIRONMENT_BYTES + 1;
    let oversized_file = std::fs::File::create(&oversized_path).unwrap();
    oversized_file.set_len(oversized_len as u64).unwrap();
    drop(oversized_file);
    let err =
        add_local_template(&fixture.root, &path_string(&oversized_path).unwrap()).unwrap_err();
    assert!(err.contains("limit is"), "{err}");

    // 3. A saved template edited externally into pathological YAML becomes a warning without freezing list_templates / template_warnings.
    let saved = save_template(&fixture.root, fixture.request()).unwrap();
    let original = std::fs::read_to_string(&saved.path).unwrap();
    let err = update_template_yaml(&fixture.root, &saved.id, &hostile, &original).unwrap_err();
    assert!(err.contains("flow-collection openers"), "{err}");

    std::fs::write(&saved.path, &hostile).unwrap();
    let listed = list_templates(&fixture.root).unwrap();
    assert!(listed.is_empty());
    let warnings = template_warnings(&fixture.root).unwrap();
    assert_eq!(warnings.len(), 1);
    assert!(
        warnings[0].contains("flow-collection openers"),
        "{warnings:?}"
    );

    // 4. Wizard save applies the exact same YAML bounds so it can never create a template that list_templates would immediately reject.
    let mut bad_request = fixture.request();
    let mut mixin = kit("node", "mixin", 3, "hub");
    mixin.arguments.push(KitArgument {
        name: "version".into(),
        description: String::new(),
        required: false,
        default: None,
        choices: vec![],
        pattern: None,
    });
    let kit_id = mixin.id.clone();
    bad_request.mixins.push(mixin);
    bad_request.arguments.insert(
        kit_id,
        BTreeMap::from([(
            "version".into(),
            "[".repeat(sandy_external::environment::MAX_ENVIRONMENT_FLOW_OPENERS + 1),
        )]),
    );
    let err = save_template(&fixture.root, bad_request).unwrap_err();
    assert!(err.contains("flow-collection openers"), "{err}");
}

#[test]
fn resolves_template_credentials_from_workloads_mixins_args_and_local_files() {
    use crate::catalog::KitCredential;

    let fixture = Fixture::new();

    // 1. Shell with no credential-declaring mixins reports an empty list.
    let mut shell_req = fixture.request();
    shell_req.name = "plain-shell".into();
    shell_req.agent = kit("shell", "workload", 3, "builtin");
    shell_req.mixins.clear();
    shell_req.arguments.clear();
    let plain = save_template(&fixture.root, shell_req).unwrap();
    assert!(plain.credentials.is_empty());

    // 2. Built-in workload (claude) + required mixin with arg interpolation + optional mixin credential are merged, expanded, and ordered required-first.
    let mut mixin = kit("provider-mixin", "mixin", 3, "hub");
    mixin.display_name = Some("Zeldoc Provider".into());
    mixin.arguments.push(KitArgument {
        name: "serviceName".into(),
        description: String::new(),
        required: false,
        default: Some("zeldoc".into()),
        choices: vec![],
        pattern: None,
    });
    mixin.credentials.push(KitCredential {
        service: "${{ kit.args.serviceName }}".into(),
        label: Some("Zeldoc API".into()),
        description: "Zeldoc API key".into(),
        required: true,
        env_var: Some("ZELDOC_API_KEY".into()),
        supports_oauth: false,
    });
    mixin.credentials.push(KitCredential {
        service: "anthropic".into(),
        label: None,
        description: "Extra anthropic note".into(),
        required: false,
        env_var: None,
        supports_oauth: false,
    });
    let mut mixed_req = fixture.request();
    mixed_req.name = "claude-zeldoc".into();
    mixed_req.agent = kit("claude", "workload", 3, "builtin");
    let mixin_id = mixin.id.clone();
    mixed_req.mixins = vec![mixin];
    mixed_req.arguments = BTreeMap::from([(
        mixin_id,
        BTreeMap::from([("serviceName".into(), "zeldoc-prod".into())]),
    )]);
    let saved = save_template(&fixture.root, mixed_req).unwrap();
    assert_eq!(saved.credentials.len(), 2);
    assert_eq!(saved.credentials[0].service, "zeldoc-prod");
    assert!(saved.credentials[0].required);
    assert!(saved.credentials[0].from_mixin);
    assert_eq!(saved.credentials[0].sources, ["Zeldoc Provider"]);
    // `anthropic` from built-in `claude` and mixin merged into one entry.
    assert_eq!(saved.credentials[1].service, "anthropic");
    assert!(!saved.credentials[1].required);
    assert!(saved.credentials[1].from_mixin);
    assert!(saved.credentials[1].supports_oauth);
    assert_eq!(saved.credentials[1].sources, ["claude", "Zeldoc Provider"]);

    // 3. Linked local sbxenv.yaml inspects local kit directories on disk and marks secrets already defined in top-level `secrets:` as defined_in_template.
    let project_dir = fixture.base.join("local-project");
    let local_kit = project_dir.join("kits").join("acme");
    std::fs::create_dir_all(&local_kit).unwrap();
    std::fs::write(
        local_kit.join("acme.yaml"),
        "schemaVersion: '3'\nkind: mixin\ndisplayName: Acme API\ncapabilities:\n  - type: com.docker.sandbox/credential@1\n    description: Acme token\n    config:\n      service: acme\n      phase: runtime\n      apiKey:\n        name: ACME_TOKEN\n",
    )
    .unwrap();
    let local_env = project_dir.join("sbxenv.yaml");
    std::fs::write(
        &local_env,
        "schemaVersion: '1'\nname: local-acme\nagent: claude\nkits:\n  - ./kits/acme\nsecrets:\n  anthropic:\n    ref: op://Private/Anthropic/key\n",
    )
    .unwrap();
    let linked = add_local_template(&fixture.root, &path_string(&local_env).unwrap()).unwrap();
    assert_eq!(linked.credentials.len(), 2);
    assert_eq!(linked.credentials[0].service, "acme");
    assert!(linked.credentials[0].required);
    assert!(!linked.credentials[0].defined_in_template);
    assert_eq!(linked.credentials[1].service, "anthropic");
    assert!(linked.credentials[1].defined_in_template);
}
