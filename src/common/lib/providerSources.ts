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

function prefixMatches(prefix: string, source: string): boolean {
  const cleaned = prefix.trim().replace(/\/+$/, "");
  return cleaned === "*" || source === cleaned || source.startsWith(`${cleaned}/`);
}

/**
 * Whether `kit.allowedSources` covers both spellings launch checks for this
 * repository. Null means the repository is not usable yet or the trust list
 * has not loaded, so no trust suggestion should be shown.
 */
export function isProviderTrusted(
  repository: string,
  trusted: string[] | null,
): boolean | null {
  if (trusted === null || !repositoryIsValid(repository)) return null;
  const source = `github.com/${normalizeRepository(repository)}`;
  return (
    trusted.some((prefix) => prefixMatches(prefix, source)) &&
    trusted.some((prefix) => prefixMatches(prefix, `${source}.git`))
  );
}
