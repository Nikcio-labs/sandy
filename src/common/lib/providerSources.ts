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

function prefixMatches(prefix: string, source: string): boolean {
  const cleaned = prefix.trim().replace(/\/+$/, "");
  return cleaned === "*" || source === cleaned || source.startsWith(`${cleaned}/`);
}

/**
 * Whether `kit.allowedSources` covers both spellings launch checks for this
 * repository. Null means the repository is not usable yet, the provider is
 * local (which never needs remote trust), or the trust list has not loaded,
 * so no trust suggestion should be shown.
 */
export function isProviderTrusted(
  repository: string,
  trusted: string[] | null,
  kind = "github",
): boolean | null {
  if (kind !== "github" || trusted === null || !repositoryIsValid(repository)) return null;
  const source = `github.com/${normalizeRepository(repository)}`;
  return (
    trusted.some((prefix) => prefixMatches(prefix, source)) &&
    trusted.some((prefix) => prefixMatches(prefix, `${source}.git`))
  );
}
