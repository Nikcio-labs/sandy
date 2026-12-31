import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Provider } from "../../../domain/catalog";
import { getProviders, saveProviders } from "../../../domain/catalog";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import Icon from "../../../common/components/Icon";
import { useTrustedProviders } from "../../../common/hooks/useTrustedProviders";
import { providerTrustStatus } from "../../../common/lib/providerSources";
import {
  defaultProviderLabel,
  normalizeProviderLocation,
  normalizeRepository,
  providerLocationIsValid,
} from "../providerRepository";
import { ProviderEditor } from "./ProviderEditor";
import "./Providers.css";

export interface ProvidersProps {
  onChange?: (providers: Provider[]) => void;
  onDirtyChange?: (dirty: boolean) => void;
  disabled?: boolean;
}

export default function Providers({ onChange, onDirtyChange, disabled = false }: ProvidersProps) {
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [saved, setSaved] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [validationVisible, setValidationVisible] = useState(false);
  const [reload, setReload] = useState(0);
  const trusted = useTrustedProviders();
  const callbacks = useRef({ onChange, onDirtyChange });
  const lock = useRef(false);
  const saveBarRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const dirty = providers !== null && JSON.stringify(providers) !== saved;
  const shownError = error ?? (trusted.list.status === "unreadable" ? trusted.list.error : null);
  const trustUnreadable = trusted.list.status === "unreadable";
  // An empty reference is valid: discovery resolves it to the latest tag.
  const incomplete =
    providers?.some(
      (provider) => provider.enabled && !providerLocationIsValid(provider.kind, provider.repository),
    ) ?? false;

  useEffect(() => {
    callbacks.current = { onChange, onDirtyChange };
  }, [onChange, onDirtyChange]);

  useEffect(() => {
    let active = true;
    getProviders()
      .then((result) => {
        if (!active) return;
        setProviders(result);
        setSaved(JSON.stringify(result));
        callbacks.current.onChange?.(result);
      })
      .catch((failure) => {
        if (active) setError(String(failure));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reload]);

  useEffect(() => {
    callbacks.current.onDirtyChange?.(loading || providers === null || dirty || incomplete);
  }, [dirty, loading, providers, incomplete]);

  // At compact heights the save bar is in flow below the cards, so an Enter submission at the top would otherwise leave its validation alert out of view.
  useEffect(() => {
    if (!validationVisible || !error) return;
    const banner = saveBarRef.current?.querySelector(".banner.error");
    if (!banner) return;
    const rect = banner.getBoundingClientRect();
    if (rect.top >= 0 && rect.bottom <= window.innerHeight) return;
    banner.scrollIntoView({ block: "nearest" });
  }, [error, validationVisible]);

  const retry = () => {
    setLoading(true);
    setError(null);
    setValidationVisible(false);
    trusted.reload();
    setReload((value) => value + 1);
  };

  const update = (next: Provider[]) => {
    setProviders(next);
    setNotice("");
    setError(null);
  };

  const trustRepository = async (provider: Provider) => {
    setNotice("");
    setError(null);
    try {
      const result = await trusted.trust(normalizeRepository(provider.repository));
      if (result) setNotice(result);
    } catch (failure) {
      setError(String(failure));
    }
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (lock.current || !providers) return;
    const invalidProviders = providers.filter(
      (provider) => !providerLocationIsValid(provider.kind, provider.repository),
    );
    if (invalidProviders.length > 0) {
      setValidationVisible(true);
      const hasInvalidLocal = invalidProviders.some((provider) => provider.kind === "local");
      setError(
        hasInvalidLocal
          ? "Give each provider a valid repository or absolute local folder path before saving."
          : "Give each provider a valid repository before saving.",
      );
      return;
    }
    lock.current = true;
    setSaving(true);
    setError(null);
    setNotice("");
    try {
      const result = await saveProviders(
        providers.map((provider) => {
          const repository = normalizeProviderLocation(provider.kind, provider.repository);
          return {
            ...provider,
            label: provider.label.trim() || defaultProviderLabel(provider.kind, repository),
            repository,
            reference: provider.kind === "local" ? "" : provider.reference.trim(),
          };
        }),
      );
      setProviders(result);
      setSaved(JSON.stringify(result));
      setValidationVisible(false);
      setNotice("Provider configuration saved to disk.");
      callbacks.current.onChange?.(result);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setSaving(false);
      lock.current = false;
    }
  };

  const enabledCount = providers?.filter((provider) => provider.enabled).length ?? 0;
  const errorBanner = shownError ? (
    <ErrorBanner
      title="Provider configuration needs attention."
      actionLabel={providers === null || trustUnreadable ? "Try again" : undefined}
      onAction={providers === null || trustUnreadable ? retry : undefined}
      disabled={loading}
    >
      <p>{shownError}</p>
    </ErrorBanner>
  ) : null;

  return (
    <section
      className="pane-section"
      aria-labelledby={`${id}-title`}
      aria-busy={loading || saving}
    >
      <h2 id={`${id}-title`} className="sr-only">
        Provider configuration
      </h2>
      <p className="paneintro">
        Enable GitHub repositories or local folders to discover their kits in Create. Leave Version
        blank for the latest release, or pick or type any tag, branch, or commit.
      </p>
      {loading && (
        <p className="statusline" role="status">
          <span className="spinner" /> Loading saved providers…
        </p>
      )}
      {errorBanner && (providers === null || loading)}
      {providers !== null && !loading && (
        <form noValidate onSubmit={(event) => void save(event)}>
          <fieldset className="catalog-unframed" disabled={disabled || saving}>
            <legend className="sr-only">Provider configuration</legend>
            <div className="providers-toolbar">
              <span className="badge pill">{enabledCount} enabled</span>
              <div className="actions">
                <button
                  type="button"
                  className="btn small"
                  onClick={() =>
                    update([
                      ...providers,
                      {
                        id: crypto.randomUUID(),
                        label: "",
                        kind: "github",
                        repository: "",
                        reference: "",
                        enabled: true,
                      },
                    ])
                  }
                >
                  <Icon name="plus" size={14} /> Add GitHub repo
                </button>
                <button
                  type="button"
                  className="btn small"
                  onClick={() =>
                    update([
                      ...providers,
                      {
                        id: crypto.randomUUID(),
                        label: "",
                        kind: "local",
                        repository: "",
                        reference: "",
                        enabled: true,
                      },
                    ])
                  }
                >
                  <Icon name="folder" size={14} /> Add local folder
                </button>
                {!providers.some(
                  (provider) =>
                    provider.kind === "github" &&
                    normalizeRepository(provider.repository) === "nikcio/docker-sandboxing",
                ) && (
                  <button
                    type="button"
                    className="textbtn"
                    onClick={() =>
                      update([
                        ...providers,
                        {
                          id: crypto.randomUUID(),
                          label: "nikcio/docker-sandboxing",
                          kind: "github",
                          repository: "nikcio/docker-sandboxing",
                          reference: "",
                          enabled: true,
                        },
                      ])
                    }
                  >
                    Add docker-sandboxing
                  </button>
                )}
              </div>
            </div>

            {providers.length > 0 ? (
              <div className="provider-cards">
                {providers.map((provider) => (
                  <ProviderEditor
                    key={provider.id}
                    provider={provider}
                    disabled={disabled || saving}
                    showValidation={validationVisible}
                    trust={providerTrustStatus(
                      provider.repository,
                      provider.kind,
                      trusted.list,
                    )}
                    trusting={
                      provider.kind === "github" &&
                      trusted.trusting !== null &&
                      trusted.trusting === normalizeRepository(provider.repository)
                    }
                    onTrust={() => void trustRepository(provider)}
                    onUpdate={(next) =>
                      update(providers.map((item) => (item.id === provider.id ? next : item)))
                    }
                    onRemove={() => update(providers.filter((item) => item.id !== provider.id))}
                  />
                ))}
              </div>
            ) : (
              <p className="note">
                No providers configured. Add a GitHub repository or a local kit folder to get
                started.
              </p>
            )}

            <div className="actionbar provider-save" ref={saveBarRef}>
              {errorBanner}
              <span className="help" role="status">
                {notice ||
                  (incomplete
                    ? "Give each enabled provider a valid repository or absolute folder path."
                    : dirty
                      ? "Unsaved provider changes"
                      : "Using the saved provider configuration")}
              </span>
              <button type="submit" className="btn primary" disabled={!dirty || saving}>
                {saving ? "Saving providers…" : "Save providers"}
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
