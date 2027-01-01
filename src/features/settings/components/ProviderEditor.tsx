import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ReactElement } from "react";
import { Banner } from "../../../common/components/Banner";
import { Button } from "../../../common/components/Button";
import { Spinner } from "../../../common/components/Progress";
import { Badge } from "../../../common/components/Badge";
import type { Provider } from "../../../domain/catalog";
import { pickKitFolder, providerVersions } from "../../../domain/catalog";
import { Combobox } from "../../../common/components/Combobox";
import Icon from "../../../common/components/Icon";
import { PathField } from "../../../common/components/PathField";
import { SwitchField } from "../../../common/components/SwitchField";
import { TextField } from "../../../common/components/TextField";
import { absolutePathCheck, validateWith } from "../../../common/lib/validation";
import type { ProviderTrust } from "../../../common/lib/providerSources";
import {
  defaultProviderLabel,
  normalizeRepository,
  repositoryIsValid,
} from "../providerRepository";

function repositoryProblem(value: string): string | null {
  if (!value.trim()) return "Enter a repository or GitHub URL.";
  return repositoryIsValid(value) ? null : "Use owner/repository or a github.com URL.";
}

function folderProblem(value: string): string | null {
  return absolutePathCheck(value, "kit folder");
}

type VersionState = {
  values: string[];
  loading: boolean;
  error: string | null;
  fetchedAt?: string;
};

/** Only a readable list missing this repository gets a card prompt; the page banner already explains a failed or pending trust read, so the card stays quiet for those instead of guessing. */
function TrustNotice({
  trust,
  enabled,
  trusting,
  disabled,
  onTrust,
}: {
  trust: ProviderTrust;
  enabled: boolean;
  trusting: boolean;
  disabled: boolean;
  onTrust: () => void;
}): ReactElement | null {
  switch (trust) {
    case "trusted":
    case "checking":
    case "unreadable":
    case "not-applicable":
      return null;
    case "needs-trust":
      if (!enabled) return null;
      return (
        <div className="provider-trust-bar">
          <div className="provider-trust-copy">
            <Icon name="shield" size={15} />
            <span>
              <strong>Not trusted yet.</strong> Add this repository to trusted providers to launch
              its kits.
            </span>
          </div>
          <Button
            size="small"
            disabled={disabled || trusting}
            onClick={onTrust}
          >
            {trusting ? (
              <>
                <Spinner /> Adding…
              </>
            ) : (
              "Add to trusted providers"
            )}
          </Button>
        </div>
      );
  }
}

export function ProviderEditor({
  provider,
  disabled,
  showValidation,
  trust,
  trusting,
  onTrust,
  onUpdate,
  onRemove,
}: {
  provider: Provider;
  disabled: boolean;
  showValidation?: boolean;
  trust: ProviderTrust;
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
          // With nothing chosen yet, default to the newest release while the user has not started typing a custom reference.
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
    // Auto-fetch releases for enabled, valid GitHub providers with no chosen reference so the latest release is populated without extra clicks.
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
              <TextField
                inputRef={renameInputRef}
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
                <Button
                  variant="icon" className="provider-rename-btn"
                  disabled={disabled}
                  aria-label={`Rename ${displayTitle}`}
                  title="Rename display name"
                  onClick={startRename}
                >
                  <Icon name="edit" size={14} />
                </Button>
              </>
            )}
            <Badge >{isLocal ? "Local folder" : "GitHub"}</Badge>
          </div>
        </div>
        <div className="provider-card-controls">
          <SwitchField
            id={`${id}-enabled`}
            className="provider-toggle"
            label={provider.enabled ? "Enabled" : "Off"}
            checked={provider.enabled}
            disabled={disabled}
            aria-label={`Enable ${displayTitle} for discovery`}
            onChange={(enabled) => onUpdate({ ...provider, enabled })}
          />
          <Button
            variant="icon" className="provider-remove-btn"
            disabled={disabled}
            onClick={onRemove}
            aria-label={`Remove ${displayTitle}`}
            title="Remove provider"
          >
            <Icon name="trash" size={16} />
          </Button>
        </div>
      </div>

      <TrustNotice
        trust={trust}
        enabled={provider.enabled}
        trusting={trusting}
        disabled={disabled}
        onTrust={onTrust}
      />

      {isLocal ? (
        <>
          <PathField
            containerClassName="provider-field"
            id={`${id}-folder`}
            label="Kit folder"
            help="Select a single kit/mixin folder or a parent folder containing multiple kits."
            required
            disabled={disabled}
            showValidation={showValidation}
            value={provider.repository}
            placeholder="Absolute path to a kit or folder of kits"
            validate={validateWith(folderProblem)}
            onChange={(event) => updateLocation(event.target.value)}
            browseDisabled={disabled || pickingFolder}
            browseContent={
              pickingFolder ? (
                <>
                  <Spinner /> Choosing…
                </>
              ) : (
                <>
                  <Icon name="folder" size={15} /> Browse…
                </>
              )
            }
            onBrowse={() => void browseFolder()}
          />
          {folderError && (
            <Banner variant="inline-error">
              <strong>Couldn&rsquo;t choose a folder.</strong> {folderError}
            </Banner>
          )}
        </>
      ) : (
        <>
          <div className="provider-fields">
            <TextField
              containerClassName="provider-field"
              id={`${id}-repository`}
              label="Repository"
              required
              disabled={disabled}
              showValidation={showValidation}
              value={provider.repository}
              placeholder="owner/repository or GitHub URL"
              validate={validateWith(repositoryProblem)}
              onChange={(event) => updateLocation(event.target.value)}
            />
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
                <Button
                  className="provider-addon-btn"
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
                    <Spinner />
                  ) : (
                    <Icon name="refresh" size={15} />
                  )}
                </Button>
              </div>
            </div>
          </div>
          {versions.error && (
            <Banner variant="inline-error">
              <strong>Couldn&rsquo;t load remote versions.</strong> {versions.error}{" "}
              <span>Your reference is kept — type one directly or refresh to retry.</span>
            </Banner>
          )}
        </>
      )}
    </article>
  );
}
