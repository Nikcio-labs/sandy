import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Provider } from "../../../domain/catalog";
import { pickKitFolder, providerVersions } from "../../../domain/catalog";
import { Combobox } from "../../../common/components/Combobox";
import Icon from "../../../common/components/Icon";
import {
  defaultProviderLabel,
  normalizeRepository,
  repositoryIsValid,
} from "../providerRepository";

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
  const [renaming, setRenaming] = useState(false);
  const [pickingFolder, setPickingFolder] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const labelBeforeRename = useRef("");
  const userEditedVersion = useRef(false);
  const repositoryKey = `${provider.kind}:${normalizeRepository(provider.repository)}`;
  const currentKey = useRef(repositoryKey);
  const inFlight = useRef(new Set<string>());
  // Latest values for async version/folder callbacks without re-triggering effects.
  const providerRef = useRef(provider);
  const onUpdateRef = useRef(onUpdate);
  useEffect(() => {
    currentKey.current = repositoryKey;
    onUpdateRef.current = onUpdate;
    providerRef.current = provider;
  }, [repositoryKey, onUpdate, provider]);

  useEffect(() => {
    if (renaming) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renaming]);

  const updateLocation = (nextRepository: string) => {
    const current = providerRef.current;
    const previousDefault = defaultProviderLabel(current.kind, current.repository);
    const keepAutoLabel = !current.label.trim() || current.label.trim() === previousDefault;
    const nextLabel = keepAutoLabel
      ? defaultProviderLabel(current.kind, nextRepository)
      : current.label;
    onUpdateRef.current({
      ...current,
      label: nextLabel,
      repository: nextRepository,
      reference: current.kind === "local" ? "" : current.reference,
    });
  };

  const browseFolder = async () => {
    if (disabled || pickingFolder) return;
    setPickingFolder(true);
    setFolderError(null);
    try {
      const selected = await pickKitFolder();
      if (selected) updateLocation(selected);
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
            : "No releases were returned. Type any tag, branch, or commit directly.",
          fetchedAt: new Date().toLocaleTimeString(),
        };
        cache.current.set(key, next);
        if (currentKey.current === key) {
          setVersions(next);
          // With nothing chosen yet, default to the newest release while the user
          // has not started typing a custom reference.
          if (values.length && !userEditedVersion.current && !providerRef.current.reference.trim()) {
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
        }
      } finally {
        inFlight.current.delete(key);
      }
    },
    [repositoryKey],
  );

  useEffect(() => {
    userEditedVersion.current = false;
    setVersions(
      cache.current.get(repositoryKey) ?? {
        values: [],
        loading: false,
        error: null,
      },
    );
    // Auto-fetch releases for enabled, valid GitHub providers with no chosen
    // reference so the latest release is populated without extra clicks.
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

  const fallbackName = defaultProviderLabel(provider.kind, provider.repository);
  const displayTitle =
    provider.label.trim() ||
    fallbackName ||
    (isLocal ? "New local folder" : "New GitHub repository");
  const isPlaceholderTitle = !provider.label.trim() && !fallbackName;

  const startRename = () => {
    labelBeforeRename.current = provider.label;
    setRenaming(true);
  };

  return (
    <article
      className={provider.enabled ? "provider-card" : "provider-card provider-card-off"}
      aria-label={displayTitle}
    >
      <div className="provider-card-head">
        <div className="provider-card-identity">
          <span className="provider-card-icon" aria-hidden="true">
            <Icon name={isLocal ? "folder" : "globe"} size={16} />
          </span>
          <div className="provider-card-title-group">
            {renaming ? (
              <input
                ref={renameInputRef}
                className="fieldcontrol provider-rename-input"
                aria-label="Display name"
                disabled={disabled}
                value={provider.label}
                placeholder={fallbackName || "Provider name"}
                onChange={(event) => onUpdate({ ...provider, label: event.target.value })}
                onBlur={() => setRenaming(false)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    setRenaming(false);
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    onUpdate({ ...provider, label: labelBeforeRename.current });
                    setRenaming(false);
                  }
                }}
              />
            ) : (
              <>
                <h3
                  className={
                    isPlaceholderTitle
                      ? "provider-card-title is-placeholder"
                      : "provider-card-title"
                  }
                >
                  {displayTitle}
                </h3>
                <button
                  type="button"
                  className="iconbtn provider-rename-btn"
                  disabled={disabled}
                  aria-label={`Rename ${displayTitle}`}
                  title="Rename display name"
                  onClick={startRename}
                >
                  <Icon name="edit" size={14} />
                </button>
              </>
            )}
            <span className="badge">{isLocal ? "Local folder" : "GitHub"}</span>
          </div>
        </div>
        <div className="provider-card-controls">
          <label className="provider-toggle" htmlFor={`${id}-enabled`}>
            <span>{provider.enabled ? "Enabled" : "Off"}</span>
            <button
              id={`${id}-enabled`}
              type="button"
              role="switch"
              className="switch"
              disabled={disabled}
              aria-checked={provider.enabled}
              aria-label={`Enable ${displayTitle} for discovery`}
              onClick={() => onUpdate({ ...provider, enabled: !provider.enabled })}
            >
              <span />
            </button>
          </label>
          <button
            type="button"
            className="iconbtn provider-remove-btn"
            disabled={disabled}
            onClick={onRemove}
            aria-label={`Remove ${displayTitle}`}
            title="Remove provider"
          >
            <Icon name="trash" size={16} />
          </button>
        </div>
      </div>

      {!isLocal && provider.enabled && trusted === false && (
        <div className="provider-trust-bar">
          <div className="provider-trust-copy">
            <Icon name="shield" size={15} />
            <span>
              <strong>Not trusted yet.</strong> Add this repository to trusted providers to launch
              its kits.
            </span>
          </div>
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
              "Add to trusted providers"
            )}
          </button>
        </div>
      )}

      {isLocal ? (
        <>
          <div className="provider-field">
            <label className="provider-field-label" htmlFor={`${id}-folder`}>
              Kit folder
            </label>
            <div className="provider-input-group">
              <input
                id={`${id}-folder`}
                className="fieldcontrol"
                required
                disabled={disabled}
                value={provider.repository}
                placeholder="Absolute path to a kit or folder of kits"
                aria-describedby={`${id}-folder-help`}
                onChange={(event) => updateLocation(event.target.value)}
              />
              <button
                type="button"
                className="btn provider-browse-btn"
                disabled={disabled || pickingFolder}
                onClick={() => void browseFolder()}
              >
                {pickingFolder ? (
                  <>
                    <span className="spinner" /> Choosing…
                  </>
                ) : (
                  <>
                    <Icon name="folder" size={15} /> Browse…
                  </>
                )}
              </button>
            </div>
            <span className="help provider-field-help" id={`${id}-folder-help`}>
              Select a single kit/mixin folder or a parent folder containing multiple kits.
            </span>
          </div>
          {folderError && (
            <div className="inline-error" role="alert">
              <strong>Couldn&rsquo;t choose a folder.</strong> {folderError}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="provider-fields">
            <div className="provider-field">
              <label className="provider-field-label" htmlFor={`${id}-repository`}>
                Repository
              </label>
              <input
                id={`${id}-repository`}
                className="fieldcontrol"
                required
                disabled={disabled}
                value={provider.repository}
                placeholder="owner/repository or GitHub URL"
                onChange={(event) => updateLocation(event.target.value)}
              />
            </div>
            <div className="provider-field">
              <label className="provider-field-label" htmlFor={`${id}-version`}>
                Version
              </label>
              <div className="provider-input-group">
                <Combobox
                  id={`${id}-version`}
                  value={provider.reference}
                  onChange={(next) => {
                    userEditedVersion.current = true;
                    onUpdate({ ...provider, reference: next });
                  }}
                  options={versions.values}
                  placeholder={versions.loading ? "Loading versions…" : "Latest release"}
                  label="Version"
                  disabled={disabled}
                  onOpen={() => {
                    if (
                      !disabled &&
                      !versions.fetchedAt &&
                      !versions.loading &&
                      repositoryIsValid(provider.repository)
                    ) {
                      void loadVersions(false);
                    }
                  }}
                  emptyHint={
                    versions.loading
                      ? "Loading versions…"
                      : versions.values.length
                        ? "Custom tag, branch, or commit will be used as typed."
                        : "Type any tag, branch, or commit, or refresh to load releases."
                  }
                />
                <button
                  type="button"
                  className="btn provider-addon-btn"
                  disabled={disabled || versions.loading || !repositoryIsValid(provider.repository)}
                  onClick={() => void loadVersions(true)}
                  aria-label={versions.loading ? "Refreshing versions…" : "Refresh versions"}
                  title={
                    versions.fetchedAt
                      ? `Refresh versions (loaded ${versions.fetchedAt})`
                      : "Refresh versions"
                  }
                >
                  {versions.loading ? (
                    <span className="spinner" />
                  ) : (
                    <Icon name="refresh" size={15} />
                  )}
                </button>
              </div>
            </div>
          </div>
          {versions.error && (
            <div className="inline-error" role="alert">
              <strong>Couldn&rsquo;t load remote versions.</strong> {versions.error}{" "}
              <span>Your reference is kept — type one directly or refresh to retry.</span>
            </div>
          )}
        </>
      )}
    </article>
  );
}
