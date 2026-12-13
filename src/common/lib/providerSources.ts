export function normalizeRepository(value: string): string {
  return value
    .trim()
    .replace(/\/+$/, "")
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/, "");
}

export function repositoryIsValid(value: string): boolean {
  return /^[\w.-]+\/[\w.-]+$/.test(normalizeRepository(value));
}

export function isAbsoluteLocalPath(value: string): boolean {
  const trimmed = value.trim();
  return /^(\/|\\\\|[a-zA-Z]:[\\/])/.test(trimmed);
}

export function normalizeLocalPath(value: string): string {
  const trimmed = value.trim();
  if (/^([a-zA-Z]:[\\/]|\/)$/.test(trimmed)) return trimmed;
  return trimmed.replace(/[\\/]+$/, "");
}

export function normalizeProviderLocation(kind: string, value: string): string {
  return kind === "local" ? normalizeLocalPath(value) : normalizeRepository(value);
}

export function providerLocationIsValid(kind: string, value: string): boolean {
  return kind === "local" ? isAbsoluteLocalPath(value) : repositoryIsValid(value);
}

/**
 * The outcome of reading `kit.allowedSources`. A failed or pending read is
 * unknown, not an empty list, so callers cannot mistake it for "nothing
 * trusted" and offer a trust action the launch check may not need.
 */
export type TrustedProviderList =
  | { status: "checking" }
  | { status: "ready"; prefixes: string[] }
  | { status: "unreadable"; error: string };

/**
 * What the trust list says about one provider. Every state is either shown to
 * the user or deliberately quiet, so a caller that only knows trusted vs not
 * cannot render nothing for an unknown list.
 */
export type ProviderTrust =
  | "trusted"
  | "needs-trust"
  | "checking"
  | "unreadable"
  /** Local folders never go through the remote trust check. */
  | "not-applicable";

function prefixMatches(prefix: string, source: string): boolean {
  // Mirrors the Rust launch check (src-tauri/src/environments/source_policy.rs);
  // src/common/lib/providerTrustCases.json is asserted by both test suites so
  // the two implementations cannot drift apart again.
  const cleaned = prefix.replace(/\/+$/, "");
  return prefix === "*" || source === cleaned || source.startsWith(`${cleaned}/`);
}

export function providerTrustStatus(
  repository: string,
  kind: string,
  list: TrustedProviderList,
): ProviderTrust {
  if (kind !== "github" || !repositoryIsValid(repository)) return "not-applicable";
  if (list.status === "checking") return "checking";
  if (list.status === "unreadable") return "unreadable";
  const source = `github.com/${normalizeRepository(repository)}`;
  const covered =
    list.prefixes.some((prefix) => prefixMatches(prefix, source)) &&
    list.prefixes.some((prefix) => prefixMatches(prefix, `${source}.git`));
  return covered ? "trusted" : "needs-trust";
}
