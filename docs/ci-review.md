# Sandy CI review: fewer runs and faster feedback

**25 December 2026 · [Reviewed revision `40d9bbd`](https://github.com/Nikcio-labs/sandy/tree/40d9bbd) · Proposals only**

Start by **batching updates to open PR branches**, **running both browser suites together**, and **giving verified release metadata a smaller check**. These address the largest source of new runs, the slowest job on frontend PRs, and nearly half of all Rust matrix launches. Keep post-merge validation for changes that have never been tested together.

## What the runs show

I examined all 90 [CI runs](https://github.com/Nikcio-labs/sandy/actions/workflows/ci.yml) created from 19 December 00:00:00 through 25 December 12:49:45 UTC, immediately before the 0.10.0 release push. There were **66 successes, 17 cancellations and 7 failures**. The 312 jobs that acquired runners and recorded steps consumed about **362 runner-minutes**, including **81 minutes on runs that ended in cancellation**.

| Source of CI runs | Runs | Cancelled | Runner-minutes | Finding |
|---|---:|---:|---:|---|
| PR heads merging `origin/main` | 58 | 3 | 189.6 | 21 branches; 20 were updated in two waves about 11 minutes apart. |
| Release Please PR updates | 11 | 7 | 107.9 | All 11 changed only metadata. One unusually slow package install accounted for 56 minutes. |
| Pushes to `main` | 12 | 7 | 40.7 | Four matched an already successful PR tree; eight did not have such a match in the sample. |
| Other PR updates | 9 | 0 | 24.2 | Includes dependency changes and merges from other feature branches. |

These are **observed costs, not forecast savings**. An updated base can expose a real integration issue. Cancellation costs overlap the rows above, and one slow download can dominate a short sample. Runner-minutes sum parallel job durations; they are neither user wait time nor a bill.

| Successful frontend PRs with no Rust matrix (55 runs) | Median | 90th percentile |
|---|---:|---:|
| Workflow creation to completion | 2m 20s | 4m 28s |
| Workflow creation to browser job start, including change detection and queuing | 32s | 2m 41s |
| Detect changed areas | 5s | 7s |
| Frontend lint, typecheck and builds | 22s | 32s |
| A11y job, including setup and both test suites | 95s | 124s |
| ↳ Chromium install including Linux dependencies | 13s | 32s |
| ↳ `pnpm test` | 41s | 46s |
| ↳ `pnpm test:storybook` | 17s | 22s |

The **A11y job finished last in all 55**. The frontend and browser jobs already run in parallel. Each production build and Storybook build took a median of just two seconds, so removing those checks would barely change feedback time.

## Recommended changes, in order

### 1. Batch branch updates instead of refreshing every open PR — high impact, low effort

Two December 22 waves merged `ab41772` and then `8bc39c8` into the same 20 branches. The only change between those bases was [one focus fix](https://github.com/Nikcio-labs/sandy/compare/ab41772...8bc39c8). The first wave alone used **58 runner-minutes**. The fix mattered: two first-wave runs failed that very focus assertion. The opportunity is to avoid updating the entire backlog twice.

- Update branches with conflicts, a relevant upstream fix, or an imminent merge. Batch the rest once the merge burst settles. If a batch is necessary, stagger it to keep slots available for active reviews.
- For infrastructure failures, use **Re-run failed jobs** on the existing run. The same splash code ran three times: [macOS never acquired a runner](https://github.com/Nikcio-labs/sandy/actions/runs/51118286664), [the next run was cancelled](https://github.com/Nikcio-labs/sandy/actions/runs/51122345514), then [the third passed](https://github.com/Nikcio-labs/sandy/actions/runs/51125247241). Linux, Windows and browser checks had already passed on the first run.
- This is a contributor or branch-update automation change. [CI](../.github/workflows/ci.yml#L3-L46) already avoids feature-branch push plus PR duplication and cancels superseded runs **on the same ref**. Cancelling across different PRs would discard valid results. Never skip CI based on a merge commit message.

### 2. Run the browser projects together — high frequency, low effort

Keep the Node boundary and release-signing checks once, then run both projects from [the existing Vitest configuration](../vite.config.ts#L84-L106) in one invocation. Add a CI script while retaining the individual [local commands](../package.json#L13-L16):

```sh
node --test scripts/boundaries.test.mjs scripts/release-signing.test.mjs &&
  pnpm exec vp test --project=app --project=storybook --run
```

In one local comparison, the separate browser runs took **21.28s + 11.21s = 32.49s**. Together they took **21.81s**, about **33% less browser time**, with the same 61 files and 419 passing tests (303 app, 116 story). All 15 Node tests also passed separately. This is a local feasibility result; compare on hosted runners before forecasting savings. Check per-project counts, axe failures, memory and flakiness. Keep one browser setup; only consider separate shards if the combined suite later dominates and there is spare runner capacity.

### 3. Replace release-PR matrix churn with a verified metadata check — high impact, medium effort

[Release Please](../.github/workflows/release.yml) ran on all 12 pushes and its GitHub App updated [PR #208](https://github.com/Nikcio-labs/sandy/pull/208/files) 11 times in the window. Every tested diff contained only `CHANGELOG.md`, `.release-please-manifest.json` and the top-level `version` in `src-tauri/tauri.conf.json`. The broad `src-tauri/*` rule requested **11 of 23 Rust matrices**, using **104.1 Rust runner-minutes**. Seven of the 11 runs were cancelled.

- In `changes`, verify the **complete diff** against the base: exact allowed paths, expected file types, only the version field changed in Tauri JSON, only the expected manifest entry changed, and matching valid release versions and changelog heading. Require the expected release PR identity as an additional check. Any other change, including Cargo files, updater settings, window configuration or a failed comparison, takes the normal path.
- Start with a lightweight metadata check plus Linux validation, avoiding repeated Windows/macOS checks (**21.9 observed runner-minutes**). After fixing `main` coverage below, consider metadata-only validation on intermediate updates with a full check on the final candidate before publishing. The current release workflow does **not** wait for push CI. Make any required pre-publish gate explicit.
- If bot churn persists, batch routine release-PR refreshes on a schedule or manual dispatch, but process merged release PRs immediately. Keep per-tag builds, signing, publication and the post-publish website call intact. Never cancel an active release to save CI time.

### 4. Remove slow package downloads from the critical path — high impact on outliers, medium effort

| Evidence | First experiment | Follow-up if still slow |
|---|---|---|
| [Linux Rust](https://github.com/Nikcio-labs/sandy/actions/runs/51118210684/job/157856810683): 68.8 MB took 54m 43s to download. The dependency step was 56m 18s; its median across 13 successful Linux jobs was 30s. | Try `apt-get install --no-install-recommends` with all required Tauri packages explicit. Bound retries and step duration; report download time separately. | Benchmark a digest-pinned, regularly rebuilt Linux CI image with WebKit/GTK development packages installed. Include image pull time and run the complete Rust suite. |
| [Browser job](https://github.com/Nikcio-labs/sandy/actions/runs/51786128524/job/160096621705): Chromium cache hit, then 8m 23s fetching 22.2 MB of fonts and libraries. Six successful install steps exceeded 100s. | Use `playwright install --with-deps --only-shell chromium` for the current headless configuration. Key the browser cache by OS, architecture, resolved Playwright version and shell mode instead of the entire pnpm lockfile. | Compare a pinned image with matching Playwright, Chromium, fonts and system dependencies. Verify layout, focus and axe results. Do not skip OS dependencies on a browser cache hit. |

`--only-shell` reduces the browser payload; it does not fix a slow Ubuntu mirror. If using a prebuilt browser image, avoid restoring a second browser copy. Set time limits from healthy cold runs and retry transient setup failures once, not test failures.

### 5. Fix `main` cancellation before suppressing duplicate pushes — coverage first, medium effort

On December 25, [a Cargo.lock push](https://github.com/Nikcio-labs/sandy/actions/runs/51784934707) lost all three Rust jobs when [a frontend push](https://github.com/Nikcio-labs/sandy/actions/runs/51785137934) superseded it. The replacement compared only its own `before..sha` and skipped Rust. **All three Rust-triggering `main` runs in the sample were cancelled.** This also interrupts the only writers of the shared Rust caches.

1. Keep PR cancellation. For `main`, either isolate concurrency by affected area so frontend-only work cannot cancel Rust, or compare the current tree with the last successfully validated ancestor per area. On missing history or uncertain state, validate everything. Give manual full runs a separate group.
2. Record potential skips in the job summary before enforcing them. Four pushes matched prior successful PR **Git tree IDs**, including [PR CI](https://github.com/Nikcio-labs/sandy/actions/runs/51785518398) and [push CI](https://github.com/Nikcio-labs/sandy/actions/runs/51786128524) for `e470233`. Those four pushes used **15.4 runner-minutes** total, an upper bound before detection and cache warming.
3. If worthwhile, skip only checks proven successful on the exact tested merge tree with the same trusted workflow, inputs and required job set. A squash SHA, PR head SHA or green workflow with skipped jobs is insufficient. Run normally on ambiguity, direct pushes, changed toolchains, cache refreshes or unmatched trees. Keep manual full validation. Do not consume untrusted PR artifacts in release jobs.

The [active rules API](https://api.github.com/repos/Nikcio-labs/sandy/rules/branches/main) reported squash PRs, non-strict checks and an empty required-check list. Classic protection settings were inaccessible. Confirm effective requirements before relying on PR-only validation. If introducing a required aggregate check, always emit it and fail on missing or failed expected jobs; workflow-level path filters can otherwise leave it pending.

### 6. Reduce macOS queue failures and Rust cache overhead — medium effort

- **Runner availability:** Four of seven failed workflows had no failing test step. GitHub [reported](https://github.com/Nikcio-labs/sandy/actions/runs/51578490436/job/159414543394) that no hosted macOS ARM runner acquired the job. The six successful macOS jobs started a median **7m 54s** after workflow creation but ran for only **48s**. First reduce metadata launches and retry just the unassigned job. If shortages persist, benchmark an available compatible runner or a temporary Intel compile check with explicit ARM validation before release. Intel is not equivalent ARM coverage.
- **Cache size:** A 22-entry snapshot contained 7.35 GiB of Rust data out of 9.99 GiB total. Median restores were **65s Linux, 46.5s Windows, 18.5s macOS**. [Current keys](../.github/workflows/ci.yml#L217-L264) omit compiler identity. [One Linux job](https://github.com/Nikcio-labs/sandy/actions/runs/51786202010/job/160096857178) updated Rust, restored 1,940 MiB via a fallback key and still spent 100s on Clippy and 126s compiling tests.
- **Experiment:** Include OS/image, architecture, `rustc -Vv` identity, profile and lock hash in target cache keys. Limit fallback to compatible compilers; exclude stale workspace binaries, duplicate unpacked sources and obsolete outputs. Compare restore plus compile plus save against dependency-only caching and a cold build. Keep trusted `main` writes. Install Clippy/rustfmt only on Linux and benchmark disabling debug info in CI dev/test profiles if diagnostics remain adequate.

### 7. Make check selection more precise — smaller savings, useful coverage fixes

The [change detector](../.github/workflows/ci.yml#L49-L135) gates the builds and browser job, but the frontend job always installs dependencies, checks Tauri alignment and runs all linting. Use explicit outputs for documentation, alignment, Node checks, browser/build and native checks.

| Change | Suggested checks |
|---|---|
| Documentation only | `node scripts/check-features.mjs` needs only Node and the checkout. It reads the index, feature guides and public APIs. Skip pnpm and type-aware lint for prose-only edits. |
| Rust source only | Native checks. Keep [Tauri alignment](../scripts/check-tauri-versions.mjs) when either dependency graph or its checker changes; it needs the installed external package. |
| `release-build.yml` only | Run the [Node signing and staging tests](../scripts/release-signing.test.mjs) with the pinned CLI on Linux, without Chromium or Storybook. Validate workflow syntax across all four YAML files. |
| Shared or missing inputs | Add `splash.html` to triggers and classification; [Vite builds it](../vite.config.ts#L128-L132). Run Rust tests for [`providerTrustCases.json`](../src-tauri/src/environments/tests.rs#L1257-L1259). Run Storybook checks for [Tauri window changes](../.storybook/viewports.ts), currently classified as Rust only. |

Reuse a YAML anchor for the identical push/PR path lists as [Website](../.github/workflows/pages.yml#L3-L18) does. Test additions, deletions, renames, mixed changes, incomplete diffs and dispatches. If keeping the separate detector, try a shallow PR merge checkout including both parents, with a reliable push-base fetch or full-validation fallback. Checkout itself was only 2s median; prioritize scheduling over Git tuning.

## Release and website opportunities

The [0.8.0](https://github.com/Nikcio-labs/sandy/actions/runs/49021984404) and [0.9.0](https://github.com/Nikcio-labs/sandy/actions/runs/49160111890) releases each took about **20 minutes elapsed and 70 runner-minutes**. These predate some workflow changes, including the website handoff. Treat them as directional evidence.

| Priority | Proposal | Evidence and trade-off |
|---|---|---|
| High for release latency | Benchmark building the Intel macOS target on Apple silicon, or cache release dependencies on the Intel runner first. | Intel took 18m 20s and 18m 01s, longest both times. [0.9.0 spent 15m 40s in Cargo](https://github.com/Nikcio-labs/sandy/actions/runs/49160111890/job/151226830683). Verify target architecture, DMG, updater archive and real Intel launch. Include ARM queue time and cache storage in the comparison. |
| High for release runner time | Compile Windows x64 once, stage regular MSI/NSIS, then use `tauri bundle` with the [Store offline WebView config](../src-tauri/tauri.microsoftstore.conf.json) and NSIS only. | Two matrix legs compile the same target. Preserve separate artifact directories and names before rebundling. Test both installers and update the matrix assertions. Serial packaging can increase wall time, so compare against the Intel path. |
| Low effort | Select only published bundle formats and benchmark `compression-level: 0` for already compressed installers. | [Linux built four formats](https://github.com/Nikcio-labs/sandy/actions/runs/49160111890/job/151226830673) but ships only AppImage and deb. [Store built a 290 MiB MSI](https://github.com/Nikcio-labs/sandy/actions/runs/49160111890/job/151226830780) that is discarded. Measure upload size and time. |
| Low priority | Download the six updater signatures in one request batch and validate each expected match locally. | The [manifest job](../.github/workflows/release-build.yml#L253-L313) makes six sequential download calls but took only 8–10s. Retain missing, empty and ambiguous signature checks. |
| Low priority | Cancel superseded Website PR builds per PR and test a frozen install filtered to `@sandy/website`. | Only four standalone Website runs occurred; builds took 13–26s. Preserve shared assets and lockfile coverage, serialized deploys, and the post-publish refresh: the [site reads live release data](../docs/website.md). |

Keep the [isolated signing job](../.github/workflows/release-build.yml#L156-L190), read-only builds, pinned tools, locked installs and exact asset checks. Avoid a new shared frontend artifact stage just to remove seven `beforeBuildCommand` calls: the measured Intel frontend build took about 3.4s, and a new dependency would delay all seven parallel builds. Dependabot already groups weekly version updates by ecosystem.

## Rollout and measurement

1. **First:** change branch-update practice and trial the combined test command. Track runs per PR, browser test counts, failures and creation-to-finish p50/p90 for the next 30 comparable frontend PRs.
2. **Next:** fix `main` cancellation and missing paths. Log proposed metadata and identical-tree skips before enabling them. Replay a Rust push followed by a frontend push, a version bump plus an updater edit, a stale-base squash and a manual dispatch. Every affected area must have a successful result or a documented equivalent.
3. **Then:** compare Linux setup and Rust cache experiments separately on warm and cold runners. Track setup outliers, failed acquisitions, runner-minutes and time to the last required result. Trial release optimizations on an unpublished build and compare the complete installer and updater inventory.

**Method:** [Actions run list](https://api.github.com/repos/Nikcio-labs/sandy/actions/workflows/ci.yml/runs?per_page=100&created=2026-12-19T00:00:00Z..2026-12-25T12:49:45Z), job/step timestamps, check annotations, selected logs and cache metadata. Workflow time uses `created_at` to `updated_at` on successful single-attempt runs; job time uses `started_at` to `completed_at` for assigned runners with steps. Percentiles use nearest rank. PR tree comparisons use the merge commit actually checked out in the detector log, not the current PR head. Branch-update counts use head commit messages; 50 of 58 matched a clean local merge of their two parents. The sample includes a concentrated batch of PR updates and should not be extrapolated to a typical month.
