//! Fixture tests for the GitHub client: endpoints, pagination, encoding,
//! transport caching, and wire-to-DTO tolerance.

use std::io::{Read, Write};
use std::net::TcpListener;
use std::thread::JoinHandle;

use super::Github;
use super::git_source;
use super::http::Http;

const MIB: usize = 1024 * 1024;

fn fixture(routes: Vec<(String, u16, String)>) -> (Github, JoinHandle<()>) {
    let (base, worker) = serve(routes);
    let client = Github::new(base.clone(), base).unwrap();
    (client, worker)
}

fn serve(routes: Vec<(String, u16, String)>) -> (String, JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        for (path, status, body) in routes {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = [0; 4096];
            let n = stream.read(&mut request).unwrap();
            let request = String::from_utf8_lossy(&request[..n]);
            assert!(
                request.starts_with(&format!("GET {path} ")),
                "unexpected request: {request}"
            );
            let reason = match status {
                200 => "OK",
                403 => "Forbidden",
                _ => "Error",
            };
            write!(
                stream,
                "HTTP/1.1 {status} {reason}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            )
            .unwrap();
        }
    });
    (base, worker)
}

#[test]
fn tags_map_wire_fields_and_tolerate_missing_commit() {
    let (github, worker) = fixture(vec![(
        "/repos/team/kits/tags?per_page=100&page=1".into(),
        200,
        r#"[{"name":"v2","commit":{"sha":"abc"}},{"name":"v1"},{"commit":{"sha":"orphan"}}]"#
            .into(),
    )]);
    let tags = github.tags("team/kits").unwrap();
    assert_eq!(tags.len(), 3);
    assert_eq!(tags[0].name.as_deref(), Some("v2"));
    assert_eq!(
        tags[0]
            .commit
            .as_ref()
            .and_then(|commit| commit.sha.as_deref()),
        Some("abc")
    );
    assert!(tags[1].commit.is_none());
    assert!(tags[2].name.is_none());
    worker.join().unwrap();
}

#[test]
fn tags_follow_pagination_until_a_short_page() {
    let first_page = serde_json::to_string(
        &(0..100)
            .map(|index| serde_json::json!({"name": format!("v{index}")}))
            .collect::<Vec<_>>(),
    )
    .unwrap();
    let (github, worker) = fixture(vec![
        (
            "/repos/team/kits/tags?per_page=100&page=1".into(),
            200,
            first_page,
        ),
        (
            "/repos/team/kits/tags?per_page=100&page=2".into(),
            200,
            r#"[{"name":"last"}]"#.into(),
        ),
    ]);
    let tags = github.tags("team/kits").unwrap();
    assert_eq!(tags.len(), 101);
    assert_eq!(tags[100].name.as_deref(), Some("last"));
    worker.join().unwrap();
}

#[test]
fn commit_references_and_file_paths_are_encoded_per_segment() {
    let (github, worker) = fixture(vec![
        (
            "/repos/team/kits/commits/feature%2Fnext%20branch".into(),
            200,
            r#"{"sha":"abc123"}"#.into(),
        ),
        (
            "/team/kits/abc123/tool%20kit/spec%2Bx.yaml".into(),
            200,
            "schemaVersion: '2'".into(),
        ),
    ]);
    let commit = github.commit("team/kits", "feature/next branch").unwrap();
    assert_eq!(commit.sha.as_deref(), Some("abc123"));
    let file = github
        .file("team/kits", "abc123", "tool kit/spec+x.yaml")
        .unwrap();
    assert_eq!(file, "schemaVersion: '2'");
    assert_eq!(
        git_source("team/kits", "feature/next branch", "tool kit"),
        "git+https://github.com/team/kits.git#ref=feature%2Fnext+branch&dir=tool+kit"
    );
    worker.join().unwrap();
}

#[test]
fn successful_responses_are_cached_between_calls() {
    // Isolated clients keep the cache local to this test. The worker serves
    // exactly one request: a second uncached call would fail against the
    // now-closed listener.
    let (github, worker) = fixture(vec![(
        "/repos/team/kits".into(),
        200,
        r#"{"default_branch":"main"}"#.into(),
    )]);
    assert_eq!(
        github
            .repository("team/kits")
            .unwrap()
            .default_branch
            .as_deref(),
        Some("main")
    );
    assert_eq!(
        github
            .repository("team/kits")
            .unwrap()
            .default_branch
            .as_deref(),
        Some("main")
    );
    worker.join().unwrap();
}

#[test]
fn transport_and_shape_errors_name_the_request() {
    let (github, worker) = fixture(vec![(
        "/repos/team/kits/tags?per_page=100&page=1".into(),
        403,
        "rate limited".into(),
    )]);
    let error = github.tags("team/kits").unwrap_err();
    assert!(error.contains("HTTP 403"), "{error}");
    assert!(error.contains("public API rate limit"), "{error}");
    worker.join().unwrap();

    let (github, worker) = fixture(vec![(
        "/repos/team/kits/tags?per_page=100&page=1".into(),
        200,
        "{}".into(),
    )]);
    let error = github.tags("team/kits").unwrap_err();
    assert_eq!(error, "GitHub tags response is not an array");
    worker.join().unwrap();
}

#[test]
fn tree_wire_fields_stay_optional_for_the_mapper() {
    let (github, worker) = fixture(vec![(
        "/repos/team/kits/git/trees/abc?recursive=1".into(),
        200,
        r#"{"tree":[{"type":"blob","path":"tool/spec.yaml"},{"type":"tree"}],"truncated":true}"#
            .into(),
    )]);
    let tree = github.tree("team/kits", "abc").unwrap();
    let entries = tree.tree.as_deref().unwrap();
    assert!(tree.truncated);
    assert_eq!(entries[0].kind, "blob");
    assert_eq!(entries[0].path.as_deref(), Some("tool/spec.yaml"));
    assert_eq!(entries[1].kind, "tree");
    assert!(entries[1].path.is_none());
    worker.join().unwrap();
}

fn bodies(
    count: usize,
    path: impl Fn(usize) -> String,
    bytes: usize,
) -> Vec<(String, u16, String)> {
    (0..count)
        .map(|index| (path(index), 200, "y".repeat(bytes)))
        .collect()
}

#[test]
fn cache_evicts_old_responses_to_stay_within_its_byte_budget() {
    let routes = bodies(80, |index| format!("/f{index}"), MIB);
    let (base, worker) = serve(routes);
    let http = Http::new().unwrap();

    for index in 0..80 {
        http.text(&format!("{base}/f{index}")).unwrap();
        assert!(
            http.retained_bytes() <= super::http::CACHE_BYTES,
            "after {} responses the cache retained {} bytes",
            index + 1,
            http.retained_bytes()
        );
    }

    // The fixture has stopped listening, so this can only succeed from the
    // cache: evicting the newest response would fail with a transport error.
    assert_eq!(http.text(&format!("{base}/f79")).unwrap().len(), MIB);
    worker.join().unwrap();
}

#[test]
fn a_max_size_response_cannot_push_retained_bytes_over_the_budget() {
    let mut routes = bodies(6, |index| format!("/f{index}"), 10 * MIB);
    routes.push(("/huge".into(), 200, "z".repeat(12 * MIB)));
    let (base, worker) = serve(routes);
    let http = Http::new().unwrap();

    for index in 0..6 {
        http.text(&format!("{base}/f{index}")).unwrap();
    }
    assert_eq!(http.retained_bytes(), 60 * MIB);

    // A response at the per-response maximum is accepted, and evicting older
    // entries must make room for it.
    assert_eq!(http.text(&format!("{base}/huge")).unwrap().len(), 12 * MIB);
    assert!(
        http.retained_bytes() <= super::http::CACHE_BYTES,
        "cache retained {} bytes",
        http.retained_bytes()
    );
    assert_eq!(http.text(&format!("{base}/huge")).unwrap().len(), 12 * MIB);
    worker.join().unwrap();
}
