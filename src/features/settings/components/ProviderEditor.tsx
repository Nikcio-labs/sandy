import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Provider } from "../../../domain/catalog";
import { pickKitFolder, providerVersions } from "../../../domain/catalog";
import Icon from "../../../common/components/Icon";
import { normalizeRepository, repositoryIsValid } from "../providerRepository";

const folderBasename = (path: string) =>
  path
    .trim()
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .pop() ?? "";

type VersionState = {
  values: string[];
  loading: boolean;
  error: string | null;
  fetchedAt?: string;
};

export function ProviderEditor({
  provider,
  disabled,
  trusted,
  trusting,
  onTrust,
  onUpdate,
  onRemove,
}: {
  provider: Provider;
  disabled: boolean;
  /** Null while the trust list is unavailable, so no misleading suggestion appears. */
  trusted: boolean | null;
  trusting: boolean;
  onTrust: () => void;
  onUpdate: (provider: Provider) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const isLocal = provider.kind === "local";
  const cache = useRef(new Map<string, VersionState>());
  const [versions, setVersions] = useState<VersionState>({
    values: [],
    loading: false,
    error: null,
  });
  const [manual, setManual] = useState(false);
  const [pickingFolder, setPickingFolder] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const repositoryKey = `${provider.kind}:${normalizeRepository(provider.repository)}`;
  const currentKey = useRef(repositoryKey);
  const inFlight = useRef(new Set<string>());
  // Latest values for the async version fetch, without making it a render effect.
  const providerRef = useRef(provider);
  const onUpdateRef = useRef(onUpdate);
  const manualRef = useRef(manual);
  useEffect(() => {
    currentKey.current = repositoryKey;
    onUpdateRef.current = onUpdate;
    providerRef.current = provider;
    manualRef.current = manual;
  }, [repositoryKey, onUpdate, provider, manual]);

  const browseFolder = async () => {
    if (disabled || pickingFolder) return;
    setPickingFolder(true);
    setFolderError(null);
    try {
      const selected = await pickKitFolder();
      if (selected) {
        const current = providerRef.current;
        const suggestedLabel = current.label.trim() || folderBasename(selected);
        onUpdateRef.current({
          ...current,
          label: suggestedLabel,
          repository: selected,
          reference: "",
        });
      }
    } catch (failure) {
      setFolderError(String(failure));
    } finally {
      setPickingFolder(false);
    }
  };

  const loadVersions = useCallback(
    async (refresh = false) => {
      const key = repositoryKey;
      if (inFlight.current.has(key)) return;
      inFlight.current.add(key);
      setVersions((previous) => ({ ...previous, loading: true, error: null }));
      try {
        const current = providerRef.current;
        const result = await providerVersions(
          {
            ...current,
            repository: normalizeRepository(current.repository),
          },
          refresh,
        );
        const values = [
          ...new Set(result.filter((value) => typeof value === "string" && value.trim())),
        ];
        const next: VersionState = {
          values,
          loading: false,
          error: values.length
            ? null
            : "No versions were returned. Enter a reference manually or try again.",
          fetchedAt: new Date().toLocaleTimeString(),
        };
        cache.current.set(key, next);
        if (currentKey.current === key) {
          setVersions(next);
          if (!values.length) setManual(true);
          // With nothing chosen yet, default to the newest release. Discovery
          // treats an empty reference as "latest", so only fill a concrete
          // selection while the user has not started typing a manual reference.
          if (values.length && !manualRef.current && !providerRef.current.reference.trim()) {
            onUpdateRef.current({ ...providerRef.current, reference: values[0] });
          }
        }
      } catch (failure) {
        if (currentKey.current === key) {
          setVersions((previous) => ({
            ...previous,
            loading: false,
            error: String(failure),
          }));
          setManual(true);
        }
      } finally {
        inFlight.current.delete(key);
      }
    },
    [repositoryKey],
  );

  useEffect(() => {
    setVersions(
      cache.current.get(repositoryKey) ?? {
        values: [],
        loading: false,
        error: null,
      },
    );
    setManual(false);
    // Auto-fetch the version list for enabled, valid GitHub providers with no
    // chosen reference so the latest release can be selected without extra clicks.
    const latest = providerRef.current;
    if (
      !disabled &&
      !isLocal &&
      latest.enabled &&
      repositoryIsValid(latest.repository) &&
      !latest.reference.trim()
    ) {
      void loadVersions();
    }
  }, [repositoryKey, provider.id, disabled, isLocal, loadVersions]);

  const hasCurrentReference = versions.values.includes(provider.reference);

  return (
    <fieldset className="fieldset" disabled={disabled}>
      <legend className="legend">{provider.label || provider.repository || "Provider"}</legend>
      <div className="sectionhead">
        <label className="check">
          <input
            type="checkbox"
            checked={provider.enabled}
            onChange={(event) => onUpdate({ ...provider, enabled: event.target.checked })}
          />
          Enabled for discovery
        </label>
        <span className="badge pill">{isLocal ? "Local folder" : "GitHub"}</span>
        <button
          type="button"
          className="textbtn"
          onClick={onRemove}
          aria-label={`Remove ${provider.label || provider.repository}`}
        >
          Remove
        </button>
      </div>
      {!isLocal && provider.enabled && trusted === false && (
        <div className="note">
          <p>
            <strong>Not trusted yet.</strong> Templates using this repository cannot launch until
            it is in the sandbox&rsquo;s trusted providers.
          </p>
          <button
            type="button"
            className="btn small"
            disabled={disabled || trusting}
            onClick={onTrust}
          >
            {trusting ? (
              <>
                <span className="spinner" /> Adding…
              </>
            ) : (
              <>
                <Icon name="shield" size={14} /> Add to trusted providers
              </>
            )}
          </button>
        </div>
      )}
      {isLocal ? (
        <>
          <div className="fields">
            <label className="field" htmlFor={`${id}-label`}>
              Display name
              <input
                id={`${id}-label`}
                required
                value={provider.label}
                placeholder="Local kits name"
                onChange={(event) => onUpdate({ ...provider, label: event.target.value })}
              />
            </label>
            <div className="field">
              <label htmlFor={`${id}-folder`}>Kit folder path</label>
              <div className="path-row">
                <input
                  id={`${id}-folder`}
                  required
                  value={provider.repository}
                  placeholder="Absolute path to a kit or kits folder"
                  aria-describedby={`${id}-folder-help`}
                  onChange={(event) =>
                    onUpdate({ ...provider, repository: event.target.value, reference: "" })
                  }
                />
                <button
                  type="button"
                  className="btn"
                  disabled={disabled || pickingFolder}
                  onClick={() => void browseFolder()}
                >
                  {pickingFolder ? (
                    <>
                      <span className="spinner" /> Choosing…
                    </>
                  ) : (
                    "Browse…"
                  )}
                </button>
              </div>
              <span className="help" id={`${id}-folder-help`}>
                Select a folder containing a single kit/mixin, or a parent folder containing
                multiple kits.
              </span>
            </div>
          </div>
          {folderError && (
            <div className="inline-error" role="alert">
              <strong>Couldn&rsquo;t choose a folder.</strong> {folderError}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="fields">
            <label className="field" htmlFor={`${id}-label`}>
              Display name
              <input
                id={`${id}-label`}
                required
                value={provider.label}
                placeholder="Provider name"
                onChange={(event) => onUpdate({ ...provider, label: event.target.value })}
              />
            </label>
            <label className="field" htmlFor={`${id}-repository`}>
              GitHub URL or owner/repository
              <input
                id={`${id}-repository`}
                required
                value={provider.repository}
                placeholder="owner/repository"
                aria-describedby={`${id}-repository-help`}
                onChange={(event) => onUpdate({ ...provider, repository: event.target.value })}
              />
              <span className="help" id={`${id}-repository-help`}>
                Use the repository root; choose its revision below.
              </span>
            </label>
          </div>
          <div className="fields">
            <label className="field" htmlFor={`${id}-version`}>
              Version / reference
              <select
                id={`${id}-version`}
                value={hasCurrentReference ? provider.reference : ""}
                disabled={!versions.values.length || versions.loading || manual}
                onChange={(event) => onUpdate({ ...provider, reference: event.target.value })}
              >
                <option value="" disabled>
                  {provider.reference
                    ? `Current: ${provider.reference}`
                    : versions.loading
                      ? "Fetching versions…"
                      : "Latest release"}
                </option>
                {versions.values.map((reference) => (
                  <option key={reference} value={reference}>
                    {reference}
                  </option>
                ))}
              </select>
            </label>
            <div className="actionbar">
              <button
                type="button"
                className="btn"
                disabled={versions.loading || !repositoryIsValid(provider.repository)}
                onClick={() => void loadVersions(true)}
              >
                {versions.loading ? (
                  <span className="spinner" />
                ) : (
                  <Icon name="refresh" size={16} />
                )}
                {versions.loading
                  ? "Fetching versions…"
                  : versions.fetchedAt
                    ? "Refresh versions"
                    : "Fetch versions"}
              </button>
              <label className="check">
                <input
                  type="checkbox"
                  checked={manual}
                  onChange={(event) => setManual(event.target.checked)}
                />
                Enter reference manually
              </label>
            </div>
          </div>
          {(manual || (!versions.values.length && !versions.loading)) && (
            <label className="field" htmlFor={`${id}-reference`}>
              Tag, branch, or commit
              <input
                id={`${id}-reference`}
                value={provider.reference}
                required={provider.enabled}
                placeholder="Reference"
                onChange={(event) => onUpdate({ ...provider, reference: event.target.value })}
              />
            </label>
          )}
          <p className="help">
            Selected reference:{" "}
            <code>
              {provider.reference || (versions.loading ? "Fetching latest…" : "Latest release")}
            </code>
            {versions.fetchedAt
              ? ` · Version list cached in this view at ${versions.fetchedAt}`
              : versions.loading
                ? " · Loading remote versions…"
                : " · Remote versions have not been loaded for this repository."}
          </p>
          {versions.error && (
            <div className="inline-error" role="alert">
              <strong>Couldn’t load remote versions.</strong> {versions.error}
              <span>
                {" "}
                Your selected reference is kept. You can enter one manually or fetch again.
              </span>
            </div>
          )}
        </>
      )}
    </fieldset>
  );
}
