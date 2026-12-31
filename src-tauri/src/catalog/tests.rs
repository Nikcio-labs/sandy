use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::TcpListener;

use sandy_external::github::Github;
use sandy_external::kit::Descriptor;

use super::descriptor::option_from_descriptor;
use super::types::{Catalog, KitOption, Provider};
use super::{BUILTIN_AGENTS, discover_with, get_providers, save_providers};
use crate::storage::unique_id;

fn fixture(routes: Vec<(&str, &str)>) -> (Github, std::thread::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let expected = routes.len();
    let mut routes: HashMap<String, String> = routes
        .into_iter()
        .map(|(p, b)| (p.to_string(), b.to_string()))
        .collect();
    let worker = std::thread::spawn(move || {
        // Descriptor raw files are fetched in parallel, so requests arrive in batches and their order is not deterministic. Every expected path must still be requested; an unexpected one panics this worker, leaving the client with a failed request.
        for _ in 0..expected {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = [0; 4096];
            let n = stream.read(&mut request).unwrap();
            let request = String::from_utf8_lossy(&request[..n]);
            let path = request
                .strip_prefix("GET ")
                .and_then(|rest| rest.split_once(' '))
                .map(|(path, _)| path)
                .unwrap_or_default();
            let body = routes
                .remove(path)
                .unwrap_or_else(|| panic!("unexpected request: {request}"));
            write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            )
            .unwrap();
        }
    });
    let api = Github::new(base.clone(), base).unwrap();
    (api, worker)
}

#[test]
fn github_api_resolves_selected_tag_and_discovers_descriptor() {
    let (api, worker) = fixture(vec![
        ("/repos/team/kits/commits/v1.0", r#"{"sha":"abc123"}"#),
        (
            "/repos/team/kits/git/trees/abc123?recursive=1",
            r#"{"tree":[{"type":"blob","path":"tool/spec.yaml"}]}"#,
        ),
        (
            "/team/kits/abc123/tool/spec.yaml",
            "schemaVersion: '2'\nkind: mixin\nname: tool\nrequires: {agent: claude}\nargs:\n  channel:\n    required: true\n    enum: [stable, beta]\n",
        ),
    ]);
    let provider = Provider {
        id: "custom".into(),
        label: "Test".into(),
        kind: "github".into(),
        repository: "team/kits".into(),
        reference: "v1.0".into(),
        enabled: true,
    };
    let result = discover_with(&api, &[provider]).unwrap();
    assert!(result.warnings.is_empty(), "{:?}", result.warnings);
    assert_eq!(result.kits.len(), 1);
    assert_eq!(
        result.kits[0].source,
        "git+https://github.com/team/kits.git#ref=abc123&dir=tool"
    );
    assert_eq!(result.kits[0].reference.as_deref(), Some("v1.0"));
    assert_eq!(result.kits[0].required_agent.as_deref(), Some("claude"));
    assert_eq!(result.kits[0].arguments[0].choices, ["stable", "beta"]);
    worker.join().unwrap();
}

#[test]
fn manual_github_branch_and_commit_do_not_list_tags() {
    for (reference, encoded) in [("feature/next", "feature%2Fnext"), ("abc123", "abc123")] {
        // The fixture has no tag endpoint. An attempt to list tags fails the expected-request assertion instead of masking the bug.
        let commit_path = format!("/repos/team/kits/commits/{encoded}");
        let (api, worker) = fixture(vec![
            (&commit_path, r#"{"sha":"abc123"}"#),
            (
                "/repos/team/kits/git/trees/abc123?recursive=1",
                r#"{"tree":[{"type":"blob","path":"tool/spec.yaml"}]}"#,
            ),
            (
                "/team/kits/abc123/tool/spec.yaml",
                "schemaVersion: '2'\nkind: mixin\nname: tool\n",
            ),
        ]);
        let provider = Provider {
            id: "manual".into(),
            label: "Manual reference".into(),
            kind: "github".into(),
            repository: "team/kits".into(),
            reference: reference.into(),
            enabled: true,
        };
        let catalog = discover_with(&api, &[provider]).unwrap();
        assert!(catalog.warnings.is_empty(), "{:?}", catalog.warnings);
        assert_eq!(catalog.kits.len(), 1);
        assert!(catalog.kits[0].source.contains("#ref=abc123&dir=tool"));
        // The configured reference is itself the version the sha resolved from.
        assert_eq!(catalog.kits[0].reference.as_deref(), Some(reference));
        worker.join().unwrap();
    }
}

#[test]
fn version_mapping_skips_tags_without_names_or_commits() {
    let (github, worker) = fixture(vec![(
        "/repos/team/kits/tags?per_page=100&page=1",
        r#"[{"name":"v2"},{"commit":{"sha":"orphan"}},{"name":null},{"name":"v1"}]"#,
    )]);
    let provider = Provider {
        id: "team".into(),
        label: "Team".into(),
        kind: "github".into(),
        repository: "team/kits".into(),
        reference: String::new(),
        enabled: true,
    };
    assert_eq!(
        super::versions_with(&github, &provider).unwrap(),
        ["v2", "v1"]
    );
    worker.join().unwrap();
}

#[test]
fn discovery_falls_back_to_the_default_branch_without_a_tag_commit() {
    let (github, worker) = fixture(vec![
        (
            "/repos/team/kits/tags?per_page=100&page=1",
            r#"[{"name":"v1"}]"#,
        ),
        ("/repos/team/kits", r#"{"default_branch":"main"}"#),
        ("/repos/team/kits/commits/main", r#"{"sha":"def456"}"#),
        (
            "/repos/team/kits/git/trees/def456?recursive=1",
            r#"{"tree":[{"type":"blob","path":"tool/spec.yaml"}]}"#,
        ),
        (
            "/team/kits/def456/tool/spec.yaml",
            "schemaVersion: '2'\nkind: mixin\nname: tool\n",
        ),
    ]);
    let provider = Provider {
        id: "team".into(),
        label: "Team".into(),
        kind: "github".into(),
        repository: "team/kits".into(),
        reference: String::new(),
        enabled: true,
    };
    let catalog = discover_with(&github, &[provider]).unwrap();
    assert!(catalog.warnings.is_empty(), "{:?}", catalog.warnings);
    assert_eq!(catalog.kits.len(), 1);
    assert!(catalog.kits[0].source.contains("#ref=def456&dir=tool"));
    // No tag resolved this commit, so its version is unknown.
    assert_eq!(catalog.kits[0].reference, None);
    worker.join().unwrap();
}

#[test]
fn normalized_v3_and_typed_filtering() {
    let descriptor =
        Descriptor::parse("schemaVersion: '3'\nkind: sandbox\nname: sbx-kit-claude\n").unwrap();
    assert_eq!(
        option_from_descriptor(
            &descriptor,
            "docker.io/docker/sbx-kit-claude:1",
            "hub",
            "fallback",
            Some("v1.2.3"),
        )
        .unwrap()
        .kind,
        "workload"
    );
    let descriptor = Descriptor::parse("schemaVersion: '3'\nkind: workload\n").unwrap();
    assert_eq!(
        option_from_descriptor(&descriptor, "source", "id", "alpine", None)
            .unwrap()
            .name,
        "alpine"
    );
    let descriptor = Descriptor::parse("schemaVersion: '1'\nkind: mixin\n").unwrap();
    assert!(option_from_descriptor(&descriptor, "s", "p", "n", None).is_err());
}

#[test]
fn discovery_reads_a_kit_comment_block_from_dockerfile() {
    let (github, worker) = fixture(vec![
        ("/repos/team/kits/commits/main", r#"{"sha":"abc123"}"#),
        (
            "/repos/team/kits/git/trees/abc123?recursive=1",
            r#"{"tree":[{"type":"blob","path":"image.dockerfile"}]}"#,
        ),
        (
            "/team/kits/abc123/image.dockerfile",
            "FROM scratch\n# kit:\n#   schemaVersion: '3'\n#   kind: mixin\n#   name: image-kit\n",
        ),
    ]);
    let provider = Provider {
        id: "team".into(),
        label: "Team".into(),
        kind: "github".into(),
        repository: "team/kits".into(),
        reference: "main".into(),
        enabled: true,
    };
    let catalog = discover_with(&github, &[provider]).unwrap();
    assert!(catalog.warnings.is_empty(), "{:?}", catalog.warnings);
    assert_eq!(catalog.kits.len(), 1);
    assert_eq!(catalog.kits[0].name, "image-kit");
    assert_eq!(
        catalog.kits[0].source,
        "git+https://github.com/team/kits.git#ref=abc123&dir="
    );
    worker.join().unwrap();
}

#[test]
fn discovery_accepts_bom_prefixed_remote_descriptors() {
    let (github, worker) = fixture(vec![
        ("/repos/team/kits/commits/main", r#"{"sha":"abc123"}"#),
        (
            "/repos/team/kits/git/trees/abc123?recursive=1",
            r#"{"tree":[{"type":"blob","path":"spec/spec.yaml"},{"type":"blob","path":"image.dockerfile"}]}"#,
        ),
        (
            "/team/kits/abc123/spec/spec.yaml",
            "\u{feff}schemaVersion: '2'\nkind: mixin\nname: bom-spec\n",
        ),
        (
            "/team/kits/abc123/image.dockerfile",
            "\u{feff}# kit:\n#   schemaVersion: '3'\n#   kind: mixin\n#   name: bom-image\nFROM scratch\n",
        ),
    ]);
    let provider = Provider {
        id: "bom".into(),
        label: "BOM".into(),
        kind: "github".into(),
        repository: "team/kits".into(),
        reference: "main".into(),
        enabled: true,
    };
    let catalog = discover_with(&github, &[provider]).unwrap();
    assert!(catalog.warnings.is_empty(), "{:?}", catalog.warnings);
    let names: Vec<&str> = catalog.kits.iter().map(|kit| kit.name.as_str()).collect();
    assert!(names.contains(&"bom-spec"), "{names:?}");
    assert!(names.contains(&"bom-image"), "{names:?}");
    worker.join().unwrap();
}

#[test]
fn descriptor_mapping_applies_defaults_to_malformed_optional_data() {
    let descriptor = Descriptor::parse(
        "schemaVersion: '3'\nkind: mixin\ndescription: 7\ndisplayName: Friendly\nrequires: []\nargs:\n  channel:\n    description: 7\n    required: 1\n    default: [stable]\n    enum: not-a-list\n  valid:\n    description: Release channel\n    required: true\n    default: stable\n    enum: [stable, beta, 3]\n  version:\n    pattern: '^$|^v[0-9]+$'\n",
    )
    .unwrap();
    let kit = option_from_descriptor(
        &descriptor,
        "source",
        "provider",
        "fallback",
        Some("v2.0.0"),
    )
    .unwrap();
    assert_eq!(kit.name, "fallback");
    assert_eq!(kit.reference.as_deref(), Some("v2.0.0"));
    // A mixin's displayName labels it in the wizard; the malformed description stays empty instead of borrowing the label.
    assert_eq!(kit.display_name.as_deref(), Some("Friendly"));
    assert_eq!(kit.description, "");
    assert_eq!(kit.required_agent, None);
    assert_eq!(kit.arguments.len(), 3);
    let malformed = &kit.arguments[0];
    assert_eq!(malformed.name, "channel");
    assert_eq!(malformed.description, "");
    assert!(!malformed.required);
    assert_eq!(malformed.default, None);
    assert!(malformed.choices.is_empty());
    assert_eq!(malformed.pattern, None);
    let valid = &kit.arguments[1];
    assert_eq!(valid.name, "valid");
    assert_eq!(valid.description, "Release channel");
    assert!(valid.required);
    assert_eq!(valid.default.as_deref(), Some("stable"));
    assert_eq!(valid.choices, ["stable", "beta"]);
    assert_eq!(kit.arguments[2].pattern.as_deref(), Some("^$|^v[0-9]+$"));
}

#[test]
fn descriptor_mapping_keeps_mixin_labels_and_blank_labels_fall_back() {
    let mixin = Descriptor::parse(
        "schemaVersion: '3'\nkind: mixin\ndisplayName: Node.js / PNPM\ndescription: Adds Node.js and PNPM.\n",
    )
    .unwrap();
    let kit = option_from_descriptor(&mixin, "source", "provider", "node", None).unwrap();
    assert_eq!(kit.display_name.as_deref(), Some("Node.js / PNPM"));
    assert_eq!(kit.description, "Adds Node.js and PNPM.");

    let blank = Descriptor::parse(
        "schemaVersion: '3'\nkind: mixin\ndisplayName: '   '\ndescription: Shell tools.\n",
    )
    .unwrap();
    let kit = option_from_descriptor(&blank, "source", "provider", "shell", None).unwrap();
    assert_eq!(kit.display_name, None);
    assert_eq!(kit.description, "Shell tools.");

    // Only mixins render a label, so workloads keep the description fallback.
    let workload =
        Descriptor::parse("schemaVersion: '3'\nkind: workload\ndisplayName: Friendly\n").unwrap();
    let kit = option_from_descriptor(&workload, "source", "provider", "workload", None).unwrap();
    assert_eq!(kit.display_name, None);
    assert_eq!(kit.description, "Friendly");
}

#[test]
fn discovery_ignores_ordinary_yaml_and_unsupported_schemas() {
    let (github, worker) = fixture(vec![
        ("/repos/team/kits/commits/main", r#"{"sha":"abc123"}"#),
        (
            "/repos/team/kits/git/trees/abc123?recursive=1",
            r#"{"tree":[{"type":"blob","path":"current/spec.yaml"},{"type":"blob","path":"old/spec.yaml"},{"type":"blob","path":"README.yaml"}]}"#,
        ),
        (
            "/team/kits/abc123/current/spec.yaml",
            "schemaVersion: '2'\nkind: mixin\nname: current\n",
        ),
        (
            "/team/kits/abc123/old/spec.yaml",
            "schemaVersion: '1'\nkind: mixin\nname: old\n",
        ),
        ("/team/kits/abc123/README.yaml", "title: documentation\n"),
    ]);
    let provider = Provider {
        id: "team".into(),
        label: "Team".into(),
        kind: "github".into(),
        repository: "team/kits".into(),
        reference: "main".into(),
        enabled: true,
    };
    let catalog = discover_with(&github, &[provider]).unwrap();
    assert!(catalog.warnings.is_empty(), "{:?}", catalog.warnings);
    assert_eq!(catalog.kits.len(), 1);
    assert_eq!(catalog.kits[0].name, "current");
    worker.join().unwrap();
}

#[test]
fn provider_failure_preserves_other_provider_results() {
    let (api, worker) = fixture(vec![
        (
            "/repos/broken/kits/tags?per_page=100&page=1",
            "invalid-json",
        ),
        (
            "/repos/team/kits/tags?per_page=100&page=1",
            r#"[{"name":"v3","commit":{"sha":"abc123"}}]"#,
        ),
        (
            "/repos/team/kits/git/trees/abc123?recursive=1",
            r#"{"tree":[{"type":"blob","path":"workload/workload.yaml"}]}"#,
        ),
        (
            "/team/kits/abc123/workload/workload.yaml",
            "schemaVersion: '3'\nkind: workload\n",
        ),
    ]);
    let providers = ["broken/kits", "team/kits"].map(|repository| Provider {
        id: repository.into(),
        label: repository.into(),
        kind: "github".into(),
        repository: repository.into(),
        reference: String::new(),
        enabled: true,
    });
    let catalog = discover_with(&api, &providers).unwrap();
    assert_eq!(catalog.kits.len(), 1);
    assert_eq!(catalog.kits[0].reference.as_deref(), Some("v3"));
    assert_eq!(catalog.warnings.len(), 1);
    assert!(catalog.warnings[0].contains("broken/kits"));
    worker.join().unwrap();
}

#[test]
fn providers_round_trip_and_report_corruption() {
    let root = std::env::temp_dir().join(format!("sandy-catalog-{}", unique_id()));
    let providers = get_providers(&root).unwrap();
    save_providers(&root, providers.clone()).unwrap();
    assert_eq!(get_providers(&root).unwrap(), providers);
    std::fs::write(root.join("providers.json"), "not json").unwrap();
    assert!(get_providers(&root).unwrap_err().contains("providers.json"));
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn default_providers_exclude_removed_hub_and_saved_entries_are_dropped() {
    let root = std::env::temp_dir().join(format!("sandy-catalog-{}", unique_id()));
    // The shipped defaults are GitHub-only.
    let defaults = get_providers(&root).unwrap();
    assert_eq!(defaults.len(), 1);
    assert_eq!(defaults[0].kind, "github");
    // An older configuration's Docker Hub entries are dropped, not fatal.
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(
        root.join("providers.json"),
        r#"[
            {"id":"hub","label":"Hub","kind":"dockerhub","repository":"https://hub.docker.com/search?type=sbx_kit","reference":"","enabled":true},
            {"id":"gh","label":"GH","kind":"github","repository":"team/kits","reference":"","enabled":true}
        ]"#,
    )
    .unwrap();
    let providers = get_providers(&root).unwrap();
    assert_eq!(providers.len(), 1);
    assert_eq!(providers[0].id, "gh");
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn discovery_merges_builtins_before_caching_so_hits_match_fresh_results() {
    let root = std::env::temp_dir().join(format!("sandy-builtin-cache-{}", unique_id()));
    let providers = [Provider {
        id: "p".into(),
        label: "P".into(),
        kind: "github".into(),
        // No fixture server: the provider discovery fails (with a warning), which is exactly the path where the built-ins matter most.
        repository: "team/kits".into(),
        reference: String::new(),
        enabled: true,
    }];
    // Only the saved configuration owns the catalog cache snapshot.
    save_providers(&root, providers.to_vec()).unwrap();
    let fresh = super::discover_kits(&root, providers.to_vec(), false).unwrap();
    assert!(
        fresh.kits.iter().any(|kit| {
            kit.provider_id == "builtin" && kit.kind == "workload" && kit.schema_version == 3
        }),
        "a fresh discovery always reports the built-ins as v3 workloads",
    );
    assert!(
        fresh
            .kits
            .iter()
            .filter(|kit| kit.provider_id == "builtin")
            .all(|kit| kit.reference.is_none()),
        "built-in shortcuts have no GitHub reference",
    );
    // The cache must hold the same catalog a fresh discovery produces; a catalog cached without the built-ins made every later discovery fall back to the frontend's unverified-copy warning.
    let cached = super::cache::read_catalog(&root, &providers).expect("cached catalog");
    assert_eq!(cached.kits, fresh.kits);
    // And a cache hit returns them too.
    let hit = super::discover_kits(&root, providers.to_vec(), false).unwrap();
    assert_eq!(hit.kits, fresh.kits);
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn ad_hoc_version_lookup_does_not_replace_the_configured_catalog_cache() {
    let root = std::env::temp_dir().join(format!("sandy-ad-hoc-cache-{}", unique_id()));
    let configured = [Provider {
        id: "p".into(),
        label: "P".into(),
        kind: "github".into(),
        repository: "team/kits".into(),
        reference: String::new(),
        enabled: true,
    }];
    save_providers(&root, configured.to_vec()).unwrap();
    super::cache::write_catalog(
        &root,
        &configured,
        &Catalog {
            kits: Vec::new(),
            warnings: vec!["configured".into()],
        },
    );

    let mut ad_hoc = configured[0].clone();
    ad_hoc.reference = "v2.0.0".into();
    // A disabled provider needs no network; built-ins still make the lookup successful and exercise the cache-write path.
    ad_hoc.enabled = false;
    let result = super::discover_kits(&root, vec![ad_hoc.clone()], true).unwrap();
    assert!(result.kits.iter().any(|kit| kit.provider_id == "builtin"));

    let cached = super::cache::read_catalog(&root, &configured).expect("configured catalog");
    assert_eq!(cached.warnings, ["configured"]);
    assert!(super::cache::read_catalog(&root, std::slice::from_ref(&ad_hoc)).is_none());
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn optional_kit_metadata_defaults_for_legacy_records() {
    // Templates saved before kit.reference existed must keep decoding, and their unknown version must stay null rather than becoming an empty tag. The same holds for display names recorded only after they became labels.
    let kit: KitOption = serde_json::from_value(serde_json::json!({
        "id": "provider:kits/tool",
        "name": "tool",
        "description": "",
        "source": "git+https://github.com/team/kits.git#ref=abc123&dir=tool",
        "schema_version": 2,
        "kind": "mixin",
        "provider_id": "provider",
        "required_agent": null,
        "arguments": [{
            "name": "version",
            "description": "",
            "required": false,
            "default": null,
            "choices": [],
        }],
    }))
    .unwrap();
    assert_eq!(kit.reference, None);
    assert_eq!(kit.display_name, None);
    assert_eq!(kit.arguments[0].pattern, None);
    let encoded = serde_json::to_value(&kit).unwrap();
    assert_eq!(encoded["reference"], serde_json::Value::Null);

    // A resolved tag and a provider label survive the template library's save/read round-trip.
    let mut resolved = kit;
    resolved.reference = Some("v1.2.3".into());
    resolved.display_name = Some("Node.js / PNPM".into());
    resolved.arguments[0].pattern = Some("v[0-9]+".into());
    let encoded = serde_json::to_value(&resolved).unwrap();
    assert_eq!(encoded["reference"], "v1.2.3");
    assert_eq!(encoded["display_name"], "Node.js / PNPM");
    assert_eq!(
        serde_json::from_value::<KitOption>(encoded).unwrap(),
        resolved
    );
}

#[test]
fn builtin_agents_match_the_documented_list() {
    assert_eq!(
        BUILTIN_AGENTS,
        [
            "claude",
            "codex",
            "copilot",
            "cursor",
            "devin",
            "docker-agent",
            "droid",
            "gemini",
            "kiro",
            "opencode",
            "shell",
        ]
    );
}

#[test]
fn discovery_cache_serves_same_configuration_and_misses_on_change() {
    let root = std::env::temp_dir().join(format!("sandy-cache-{}", unique_id()));
    let providers = [Provider {
        id: "p".into(),
        label: "P".into(),
        kind: "github".into(),
        repository: "nikcio/docker-sandboxing".into(),
        reference: String::new(),
        enabled: true,
    }];
    assert!(super::cache::read_catalog(&root, &providers).is_none());
    super::cache::write_catalog(
        &root,
        &providers,
        &Catalog {
            kits: Vec::new(),
            warnings: vec!["from-cache".into()],
        },
    );
    let cached = super::cache::read_catalog(&root, &providers).expect("cached catalog");
    assert_eq!(cached.warnings, ["from-cache"]);

    // A changed configuration must not be served the old result.
    let mut changed = providers[0].clone();
    changed.reference = "v9.9.9".into();
    assert!(super::cache::read_catalog(&root, std::slice::from_ref(&changed)).is_none());

    // A v4 entry matches this provider configuration but predates kit argument patterns, so decoding it would hide every provider pattern.
    let path = root.join("cache").join("catalog.json");
    let mut entry: serde_json::Value =
        serde_json::from_slice(&std::fs::read(&path).unwrap()).unwrap();
    entry["fingerprint"] = format!("4:{}", serde_json::to_string(&providers).unwrap()).into();
    std::fs::write(&path, serde_json::to_vec(&entry).unwrap()).unwrap();
    assert!(super::cache::read_catalog(&root, &providers).is_none());

    std::fs::write(path, "not json").unwrap();
    assert!(super::cache::read_catalog(&root, &providers).is_none());
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn version_cache_keeps_entries_per_provider_and_misses_on_change() {
    let root = std::env::temp_dir().join(format!("sandy-cache-{}", unique_id()));
    let provider = Provider {
        id: "p".into(),
        label: "P".into(),
        kind: "github".into(),
        repository: "team/kits".into(),
        reference: String::new(),
        enabled: true,
    };
    assert!(super::cache::read_versions(&root, &provider).is_none());
    super::cache::write_versions(&root, &provider, &["v1".into(), "v0".into()]);
    assert_eq!(
        super::cache::read_versions(&root, &provider).expect("cached versions"),
        ["v1", "v0"]
    );

    // A second provider's entry coexists with the first.
    let mut other = provider.clone();
    other.id = "q".into();
    other.repository = "other/kits".into();
    super::cache::write_versions(&root, &other, &["x".into()]);
    assert_eq!(
        super::cache::read_versions(&root, &provider).unwrap(),
        ["v1", "v0"]
    );
    assert_eq!(super::cache::read_versions(&root, &other).unwrap(), ["x"]);

    // A changed reference invalidates the entry: the fingerprint is deliberately per-configuration, so a stale list can never mask a reference switch.
    let mut changed = provider.clone();
    changed.reference = "v1.0".into();
    assert!(super::cache::read_versions(&root, &changed).is_none());

    // Re-writing replaces instead of appending duplicates.
    super::cache::write_versions(&root, &provider, &["v2".into()]);
    assert_eq!(
        super::cache::read_versions(&root, &provider).unwrap(),
        ["v2"]
    );
    let bytes = std::fs::read_to_string(root.join("cache").join("versions.json")).unwrap();
    assert_eq!(bytes.matches("\"key\"").count(), 2, "{bytes}");
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn local_provider_discovers_single_kit_folder() {
    let root = std::env::temp_dir().join(format!("sandy-local-kit-{}", unique_id()));
    let kit_dir = root.join("node-tool");
    std::fs::create_dir_all(&kit_dir).unwrap();
    std::fs::write(
        kit_dir.join("Dockerfile"),
        "# kit:\n#   schemaVersion: '3'\n#   kind: mixin\n#   displayName: Local Node\n#   description: Local node toolchain\n#   args:\n#     nodeVersion:\n#       default: '22'\nFROM scratch\n",
    )
    .unwrap();
    let canonical = crate::paths::canonicalize(&kit_dir).unwrap();
    let provider = Provider {
        id: "local-node".into(),
        label: "Local Node".into(),
        kind: "local".into(),
        repository: canonical.to_string_lossy().into_owned(),
        reference: String::new(),
        enabled: true,
    };

    let catalog = super::discover_kits(&root, vec![provider.clone()], false).unwrap();
    assert!(catalog.warnings.is_empty(), "{:?}", catalog.warnings);
    let found = catalog
        .kits
        .iter()
        .find(|kit| kit.provider_id == "local-node")
        .expect("discovered local mixin");
    assert_eq!(found.name, "node-tool");
    assert_eq!(found.display_name.as_deref(), Some("Local Node"));
    assert_eq!(found.description, "Local node toolchain");
    assert_eq!(found.source, canonical.to_string_lossy());
    assert_eq!(found.schema_version, 3);
    assert_eq!(found.kind, "mixin");
    assert_eq!(found.reference, None);
    assert_eq!(found.arguments.len(), 1);
    assert_eq!(found.arguments[0].name, "nodeVersion");
    assert_eq!(found.arguments[0].default.as_deref(), Some("22"));
    assert!(
        super::provider_versions(&root, provider, false)
            .unwrap()
            .is_empty()
    );

    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn local_provider_discovers_bom_prefixed_descriptors() {
    let root = std::env::temp_dir().join(format!("sandy-local-kit-bom-{}", unique_id()));
    let spec_kit = root.join("spec-kit");
    let image_kit = root.join("image-kit");
    std::fs::create_dir_all(&spec_kit).unwrap();
    std::fs::create_dir_all(&image_kit).unwrap();
    std::fs::write(
        spec_kit.join("spec.yaml"),
        "\u{feff}schemaVersion: '2'\nkind: mixin\nname: bom-spec\n",
    )
    .unwrap();
    std::fs::write(
        image_kit.join("Dockerfile"),
        "\u{feff}# kit:\n#   schemaVersion: '3'\n#   kind: mixin\n#   name: bom-image\nFROM scratch\n",
    )
    .unwrap();
    let canonical = crate::paths::canonicalize(&root).unwrap();
    let provider = Provider {
        id: "local-bom".into(),
        label: "Local BOM".into(),
        kind: "local".into(),
        repository: canonical.to_string_lossy().into_owned(),
        reference: String::new(),
        enabled: true,
    };

    let catalog = super::discover_kits(&root, vec![provider], false).unwrap();
    assert!(catalog.warnings.is_empty(), "{:?}", catalog.warnings);
    let names: Vec<&str> = catalog.kits.iter().map(|kit| kit.name.as_str()).collect();
    assert!(names.contains(&"bom-spec"), "{names:?}");
    assert!(names.contains(&"bom-image"), "{names:?}");

    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn local_provider_discovers_parent_folder_with_multiple_kits_and_rescans_edits() {
    let root = std::env::temp_dir().join(format!("sandy-local-parent-{}", unique_id()));
    let kits_root = root.join("my-kits");
    let mixin_a = kits_root.join("mixins").join("rust");
    let mixin_b = kits_root.join("legacy-v2");
    let ambiguous = kits_root.join("ambiguous");
    std::fs::create_dir_all(&mixin_a).unwrap();
    std::fs::create_dir_all(&mixin_b).unwrap();
    std::fs::create_dir_all(&ambiguous).unwrap();
    std::fs::create_dir_all(kits_root.join(".git")).unwrap();

    std::fs::write(
        mixin_a.join("Dockerfile"),
        "# kit:\n#   schemaVersion: '3'\n#   kind: mixin\n#   name: rust-local\nFROM scratch\n",
    )
    .unwrap();
    std::fs::write(
        mixin_b.join("spec.yaml"),
        "schemaVersion: 2\nkind: mixin\nname: legacy-tool\ndescription: V2 tool\n",
    )
    .unwrap();
    // Ignored because it lives under .git.
    std::fs::write(
        kits_root.join(".git").join("spec.yaml"),
        "schemaVersion: 2\nkind: mixin\nname: ignored-git\n",
    )
    .unwrap();
    // Ambiguous directory with two descriptors must be dropped with a warning.
    std::fs::write(
        ambiguous.join("a.dockerfile"),
        "# kit:\n#   schemaVersion: '3'\n#   kind: mixin\n#   name: first\nFROM scratch\n",
    )
    .unwrap();
    std::fs::write(
        ambiguous.join("b.dockerfile"),
        "# kit:\n#   schemaVersion: '3'\n#   kind: mixin\n#   name: second\nFROM scratch\n",
    )
    .unwrap();

    let canonical_root = crate::paths::canonicalize(&kits_root).unwrap();
    let provider = Provider {
        id: "local-parent".into(),
        label: "Team local kits".into(),
        kind: "local".into(),
        repository: canonical_root.to_string_lossy().into_owned(),
        reference: String::new(),
        enabled: true,
    };

    let catalog = super::discover_kits(&root, vec![provider.clone()], false).unwrap();
    let local_kits: Vec<_> = catalog
        .kits
        .iter()
        .filter(|kit| kit.provider_id == "local-parent")
        .collect();
    assert_eq!(local_kits.len(), 2, "{local_kits:?}");
    assert!(
        local_kits
            .iter()
            .any(|kit| kit.name == "rust-local" && kit.schema_version == 3)
    );
    assert!(
        local_kits
            .iter()
            .any(|kit| kit.name == "legacy-tool" && kit.schema_version == 2)
    );
    assert!(
        catalog
            .warnings
            .iter()
            .any(|warning| warning.contains("multiple kit descriptors in one directory")),
        "{:?}",
        catalog.warnings
    );

    // Adding a new local mixin on disk is picked up immediately without refresh=true.
    let mixin_c = kits_root.join("python");
    std::fs::create_dir_all(&mixin_c).unwrap();
    std::fs::write(
        mixin_c.join("Dockerfile"),
        "# kit:\n#   schemaVersion: '3'\n#   kind: mixin\n#   name: python-local\nFROM scratch\n",
    )
    .unwrap();
    let rescanned = super::discover_kits(&root, vec![provider], false).unwrap();
    assert!(
        rescanned
            .kits
            .iter()
            .any(|kit| kit.provider_id == "local-parent" && kit.name == "python-local")
    );

    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn local_provider_rejects_relative_paths_and_warns_on_missing_folder() {
    let root = std::env::temp_dir().join(format!("sandy-local-invalid-{}", unique_id()));
    let relative = Provider {
        id: "rel".into(),
        label: "Relative".into(),
        kind: "local".into(),
        repository: "./kits".into(),
        reference: String::new(),
        enabled: true,
    };
    let error = save_providers(&root, vec![relative]).unwrap_err();
    assert!(error.contains("absolute"), "{error}");

    let missing_path = root.join("does-not-exist");
    let missing = Provider {
        id: "missing".into(),
        label: "Missing folder".into(),
        kind: "local".into(),
        repository: missing_path.to_string_lossy().into_owned(),
        reference: String::new(),
        enabled: true,
    };
    save_providers(&root, vec![missing.clone()]).unwrap();
    let catalog = super::discover_kits(&root, vec![missing], false).unwrap();
    assert!(
        catalog
            .warnings
            .iter()
            .any(|warning| warning.contains("Missing folder")),
        "{:?}",
        catalog.warnings
    );
    assert!(catalog.kits.iter().any(|kit| kit.provider_id == "builtin"));
    std::fs::remove_dir_all(root).unwrap();
}

fn synthetic_kit(id: &str, provider_id: &str, desc_len: usize) -> KitOption {
    KitOption {
        id: id.into(),
        name: id.into(),
        display_name: None,
        description: "x".repeat(desc_len),
        source: format!("github.com/team/kits//{id}"),
        schema_version: 3,
        kind: "mixin".into(),
        provider_id: provider_id.into(),
        required_agent: None,
        reference: Some("v1.0.0".into()),
        arguments: vec![],
        credentials: vec![],
    }
}

#[test]
fn retained_bytes_matches_exact_serialized_json_length() {
    let kit = synthetic_kit("node", "team", 1024);
    assert_eq!(
        kit.retained_bytes(),
        serde_json::to_vec(&kit).unwrap().len()
    );
}

#[test]
fn provider_kits_caps_retained_metadata_and_reclaims_ambiguous_directories() {
    let mut collector = super::ProviderKits::with_limit("Team Kits", 4_096);
    let first = synthetic_kit("dup-a", "team", 2_000);
    let second = KitOption {
        source: first.source.clone(),
        ..synthetic_kit("dup-b", "team", 2_000)
    };
    assert!(collector.admit("dir-a".into(), "dir-a/a.yaml", first));
    // Ambiguous directory invalidates the first kit and reclaims its bytes.
    assert!(collector.admit("dir-a".into(), "dir-a/b.yaml", second));
    assert!(collector.admit(
        "dir-b".into(),
        "dir-b/spec.yaml",
        synthetic_kit("ok-1", "team", 2_000)
    ));
    // Exceeding the limit returns false so callers stop fetching remaining files.
    assert!(!collector.admit(
        "dir-c".into(),
        "dir-c/spec.yaml",
        synthetic_kit("too-much", "team", 2_500)
    ));

    let catalog = collector.finish(12);
    assert_eq!(catalog.kits.len(), 1);
    assert_eq!(catalog.kits[0].id, "ok-1");
    assert!(
        catalog
            .warnings
            .iter()
            .any(|w| w.contains("discovery limit") && w.contains("12 remaining")),
        "{:?}",
        catalog.warnings
    );
}

#[test]
fn bound_catalog_caps_total_metadata_while_preserving_builtins() {
    let mut catalog = Catalog {
        kits: vec![
            synthetic_kit("k1", "p1", 2_000),
            synthetic_kit("k2", "p2", 2_000),
            synthetic_kit("k3", "p3", 2_000),
        ],
        warnings: vec![],
    };
    super::append_builtins(&mut catalog);
    super::bound_catalog(&mut catalog, 5_000);
    let non_builtins: Vec<_> = catalog
        .kits
        .iter()
        .filter(|kit| kit.provider_id != "builtin")
        .collect();
    assert_eq!(non_builtins.len(), 2);
    assert_eq!(
        catalog
            .kits
            .iter()
            .filter(|kit| kit.provider_id == "builtin")
            .count(),
        super::BUILTIN_AGENTS.len()
    );
    assert!(
        catalog
            .warnings
            .iter()
            .any(|w| w.contains("catalog limit") && w.contains("1 kit was omitted")),
        "{:?}",
        catalog.warnings
    );
}

#[test]
fn local_discovery_stops_reading_once_provider_metadata_budget_is_reached() {
    let root = std::env::temp_dir().join(format!("sandy-local-budget-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&root).unwrap();
    // Build a valid descriptor whose expanded JSON size is ~350 KiB (within the 512 KiB expanded scalar cap), repeated across 16 directories (>4 MiB).
    let leaf = "a".repeat(32 * 1024);
    let descriptor = format!(
        "schemaVersion: '3'\nkind: mixin\nname: big\ndescription: &d \"{leaf}\"\nargs:\n  a1:\n    description: *d\n  a2:\n    description: *d\n  a3:\n    description: *d\n  a4:\n    description: *d\n  a5:\n    description: *d\n  a6:\n    description: *d\n  a7:\n    description: *d\n  a8:\n    description: *d\n  a9:\n    description: *d\n  a10:\n    description: *d\n"
    );
    for i in 0..16 {
        let dir = root.join(format!("kit-{i:02}"));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("spec.yaml"), &descriptor).unwrap();
    }
    let provider = Provider {
        id: "local-big".into(),
        label: "Big local".into(),
        kind: "local".into(),
        repository: root.to_string_lossy().into_owned(),
        reference: String::new(),
        enabled: true,
    };
    let catalog = super::local::discover_local(&provider).unwrap();
    assert!(!catalog.kits.is_empty() && catalog.kits.len() < 16);
    let total_bytes: usize = catalog.kits.iter().map(KitOption::retained_bytes).sum();
    assert!(total_bytes <= super::PROVIDER_METADATA_BUDGET);
    assert!(
        catalog
            .warnings
            .iter()
            .any(|w| w.contains("discovery limit")),
        "{:?}",
        catalog.warnings
    );
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn oversized_cached_catalog_is_ignored_without_deserializing() {
    let root = std::env::temp_dir().join(format!("sandy-oversized-cache-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&root).unwrap();
    let providers = super::get_providers(&root).unwrap();
    let cache_dir = root.join("cache");
    std::fs::create_dir_all(&cache_dir).unwrap();
    let cache_file = cache_dir.join("catalog.json");
    // Sparse file larger than 2 * CATALOG_METADATA_BUDGET with invalid JSON: read_catalog must reject it from metadata length without reading/parsing.
    let file = std::fs::File::create(&cache_file).unwrap();
    file.set_len((super::CATALOG_METADATA_BUDGET as u64) * 2 + 1)
        .unwrap();
    drop(file);
    assert!(super::cache::read_catalog(&root, &providers).is_none());
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn descriptor_accepts_every_argument_name_sbx_accepts() {
    // `sbx kit validate` accepts these, including names that are also Object.prototype members, so discovery must not exclude such kits.
    let descriptor = Descriptor::parse(
        "schemaVersion: '2'\nkind: mixin\nname: names\nargs:\n  constructor: {}\n  __proto__: {}\n  toString: {}\n  API_KEY: {}\n  _private: {}\n  region2: {}\n  api-key: {}\n  two--hyphens: {}\n",
    )
    .unwrap();
    let kit = option_from_descriptor(&descriptor, "source", "provider", "fallback", None).unwrap();
    let names: Vec<&str> = kit
        .arguments
        .iter()
        .map(|argument| argument.name.as_str())
        .collect();
    assert_eq!(
        names,
        [
            "API_KEY",
            "__proto__",
            "_private",
            "api-key",
            "constructor",
            "region2",
            "toString",
            "two--hyphens"
        ]
    );
}

#[test]
fn descriptor_rejects_argument_names_outside_the_schema_v2_grammar() {
    // `sbx kit validate` reports each of these as an invalid argument name, so a discovered kit using one would fail at launch.
    for name in ["", "1abc", "-abc", "a.b", "api key", "api:key", "naïve"] {
        let descriptor = Descriptor::parse(&format!(
            "schemaVersion: '2'\nkind: mixin\nname: bad\nargs:\n  \"{name}\": {{}}\n"
        ))
        .unwrap();
        let error = option_from_descriptor(&descriptor, "source", "provider", "fallback", None)
            .expect_err("argument name outside the sbx grammar must be refused");
        assert!(error.contains("argument name"), "{name}: {error}");
    }
}

#[test]
fn one_kit_with_an_invalid_argument_name_does_not_hide_the_catalog() {
    let (github, worker) = fixture(vec![
        ("/repos/team/kits/commits/v1.0", r#"{"sha":"abc123"}"#),
        (
            "/repos/team/kits/git/trees/abc123?recursive=1",
            r#"{"tree":[{"type":"blob","path":"bad/spec.yaml"},{"type":"blob","path":"good/spec.yaml"}]}"#,
        ),
        (
            "/team/kits/abc123/bad/spec.yaml",
            "schemaVersion: '2'\nkind: mixin\nname: bad\nargs:\n  \"a.b\": {required: true}\n",
        ),
        (
            "/team/kits/abc123/good/spec.yaml",
            "schemaVersion: '2'\nkind: mixin\nname: good\nargs:\n  api-key: {required: true}\n",
        ),
    ]);
    let provider = Provider {
        id: "provider".into(),
        label: "Test".into(),
        kind: "github".into(),
        repository: "team/kits".into(),
        reference: "v1.0".into(),
        enabled: true,
    };
    let catalog = discover_with(&github, &[provider]).unwrap();
    assert_eq!(catalog.kits.len(), 1, "{:?}", catalog.warnings);
    assert_eq!(catalog.kits[0].name, "good");
    assert_eq!(catalog.kits[0].arguments[0].name, "api-key");
    assert_eq!(catalog.warnings.len(), 1, "{:?}", catalog.warnings);
    assert!(catalog.warnings[0].contains("bad/spec.yaml"));
    assert!(catalog.warnings[0].contains("a.b"));
    worker.join().unwrap();
}

#[test]
fn maps_v3_and_v2_descriptor_credentials_and_builtins() {
    let v3 = Descriptor::parse(
        "schemaVersion: '3'\nkind: mixin\ndisplayName: Zeldoc\ncapabilities:\n  - type: com.docker.sandbox/credential@1\n    name: Zeldoc key\n    description: Zeldoc API key\n    config:\n      service: zeldoc\n      phase: runtime\n      apiKey:\n        name: ZELDOC_API_KEY\n        proxyManaged: true\n  - type: com.docker.sandbox/credential@1\n    optional: true\n    description: Optional uniform key\n    config:\n      service: uniform\n      phase: [install, runtime]\n      apiKey:\n        name: UNIFORM_API_KEY\n",
    )
    .unwrap();
    let kit_v3 = option_from_descriptor(&v3, "github.com/team/kits", "p", "zeldoc", None).unwrap();
    assert_eq!(kit_v3.credentials.len(), 2);
    assert_eq!(kit_v3.credentials[0].service, "zeldoc");
    assert_eq!(kit_v3.credentials[0].label.as_deref(), Some("Zeldoc key"));
    assert!(kit_v3.credentials[0].required);
    assert_eq!(
        kit_v3.credentials[0].env_var.as_deref(),
        Some("ZELDOC_API_KEY")
    );
    assert_eq!(kit_v3.credentials[1].service, "uniform");
    assert!(!kit_v3.credentials[1].required);

    let v2 = Descriptor::parse(
        "schemaVersion: '2'\nkind: mixin\nname: legacy\ncredentials:\n  - service: zeldoc\n    required: true\n    description: Required v2\n  - service: uniform\n    description: Optional by default in v2\n",
    )
    .unwrap();
    let kit_v2 = option_from_descriptor(&v2, "github.com/team/kits", "p", "legacy", None).unwrap();
    assert_eq!(kit_v2.credentials.len(), 2);
    assert!(kit_v2.credentials[0].required);
    assert!(!kit_v2.credentials[1].required);

    let mut catalog = Catalog::default();
    super::append_builtins(&mut catalog);
    let claude = catalog.kits.iter().find(|k| k.name == "claude").unwrap();
    assert_eq!(claude.credentials.len(), 1);
    assert_eq!(claude.credentials[0].service, "anthropic");
    assert!(!claude.credentials[0].required);
    assert!(claude.credentials[0].supports_oauth);

    let shell = catalog.kits.iter().find(|k| k.name == "shell").unwrap();
    assert!(shell.credentials.is_empty());
}
