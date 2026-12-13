import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Provider } from "../../../domain/catalog";
import { getProviders, saveProviders } from "../../../domain/catalog";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { useTrustedProviders } from "../../../common/hooks/useTrustedProviders";
import { isProviderTrusted } from "../../../common/lib/providerSources";
import {
  normalizeProviderLocation,
  normalizeRepository,
  providerLocationIsValid,
} from "../providerRepository";
import { ProviderEditor } from "./ProviderEditor";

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
  const [reload, setReload] = useState(0);
  const trusted = useTrustedProviders();
  const callbacks = useRef({ onChange, onDirtyChange });
  const lock = useRef(false);
  const id = useId();
  const dirty = providers !== null && JSON.stringify(providers) !== saved;
  const shownError = error ?? trusted.error;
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

  const retry = () => {
    setLoading(true);
    setError(null);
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
      (provider) => !provider.label.trim() || !providerLocationIsValid(provider.kind, provider.repository),
    );
    if (invalidProviders.length > 0) {
      const hasInvalidLocal = invalidProviders.some((provider) => provider.kind === "local");
      setError(
        hasInvalidLocal
          ? "Give each provider a name and a valid repository or absolute local folder path before saving."
          : "Give each provider a name and a valid repository before saving.",
      );
      return;
    }
    lock.current = true;
    setSaving(true);
    setError(null);
    setNotice("");
    try {
      const result = await saveProviders(
        providers.map((provider) => ({
          ...provider,
          label: provider.label.trim(),
          repository: normalizeProviderLocation(provider.kind, provider.repository),
          reference: provider.kind === "local" ? "" : provider.reference.trim(),
        })),
      );
      setProviders(result);
      setSaved(JSON.stringify(result));
      setNotice("Provider configuration saved to disk.");
      callbacks.current.onChange?.(result);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setSaving(false);
      lock.current = false;
    }
  };

  return (
    <section
      className="group group-body"
      aria-labelledby={`${id}-title`}
      aria-busy={loading || saving}
    >
      <div className="sectionhead">
        <div>
          <h2 id={`${id}-title`} className="sr-only">
            Provider configuration
          </h2>
          <p className="help intro">
            Enable a GitHub repository or local kit folder to find its kits in Create. Trust GitHub
            repositories separately to allow launches.
          </p>
        </div>
        {providers !== null && (
          <span className="badge pill">
            {providers.filter((provider) => provider.enabled).length} enabled
          </span>
        )}
      </div>
      {loading && (
        <p className="statusline" role="status">
          <span className="spinner" /> Loading saved providers…
        </p>
      )}
      {shownError && (
        <ErrorBanner
          title="Provider configuration needs attention."
          actionLabel={providers === null || trusted.error ? "Try again" : undefined}
          onAction={providers === null || trusted.error ? retry : undefined}
          disabled={loading}
        >
          <p>{shownError}</p>
        </ErrorBanner>
      )}
      {providers !== null && !loading && (
        <form onSubmit={(event) => void save(event)}>
          <fieldset className="catalog-unframed" disabled={disabled || saving}>
            <legend className="sr-only">Provider configuration</legend>
            {providers.map((provider) => (
              <ProviderEditor
                key={provider.id}
                provider={provider}
                disabled={disabled || saving}
                trusted={isProviderTrusted(provider.repository, trusted.trusted, provider.kind)}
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
            {!providers.length && (
              <p className="note">
                No providers configured. Add a GitHub repository or a local kit folder to get
                started.
              </p>
            )}
            <div className="actionbar">
              <button
                type="button"
                className="btn"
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
                Add provider
              </button>
              <button
                type="button"
                className="btn"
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
                Add local folder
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
                        label: "Docker sandboxing",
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
            <div className="actionbar provider-save">
              <span className="help" role="status">
                {notice ||
                  (incomplete
                    ? "Give each enabled provider a valid repository URL or absolute folder path."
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
