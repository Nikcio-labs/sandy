import type { Provider } from "../../../domain/catalog";
import Icon from "../../../common/components/Icon";
import { CheckboxField } from "../../../common/components/CheckboxField";
import { isProviderTrusted } from "../../../common/lib/providerSources";

const repositoryName = (repository: string) =>
  repository
    .trim()
    .replace(/\/$/, "")
    .replace(/^https:\/\/github\.com\//, "")
    .replace(/\.git$/, "");

/**
 * Step 1's provider selection and discovery actions. Toggles start from the
 * saved Settings state and only affect this wizard; discovery and per-provider
 * refreshes read exactly the selected sources.
 */
export function DiscoveryStep({
  providers,
  selection,
  trusted,
  trusting,
  loading,
  busy,
  discovering,
  freshProvider,
  onToggleProvider,
  onTrustProvider,
  onFetchFresh,
  onNext,
}: {
  providers: Provider[] | null;
  selection: Record<string, boolean>;
  trusted: string[] | null;
  trusting: string | null;
  loading: boolean;
  busy: boolean;
  discovering: boolean;
  freshProvider: string | null;
  onToggleProvider: (providerId: string, enabled: boolean) => void;
  onTrustProvider: (provider: Provider) => void;
  onFetchFresh: (provider: Provider) => void;
  onNext: () => void;
}) {
  const enabled =
    providers?.filter((provider) => selection[provider.id] ?? provider.enabled) ?? [];
  const locked = busy || freshProvider !== null || trusting !== null;

  return (
    <>
      <div className="provider-sources" aria-busy={loading}>
        {loading && (
          <p className="statusline" role="status">
            <span className="spinner" /> Loading your providers…
          </p>
        )}
        {!loading && providers && providers.length > 0 && (
          <ul className="provider-list" aria-label="Providers">
            {providers.map((provider) => {
              const checked = selection[provider.id] ?? provider.enabled;
              const isLocal = provider.kind === "local";
              const repository = isLocal
                ? provider.repository.trim()
                : repositoryName(provider.repository);
              const label = provider.label.trim() || repository || "Kit source";
              const fetching = freshProvider === provider.id;
              const needsTrust =
                checked && isProviderTrusted(provider.repository, trusted, provider.kind) === false;
              return (
                <li key={provider.id} className={checked ? undefined : "provider-off"}>
                  <CheckboxField
                    className="provider-toggle"
                    checked={checked}
                    disabled={busy}
                    onChange={(event) => onToggleProvider(provider.id, event.target.checked)}
                  >
                    <Icon name={isLocal ? "folder" : "globe"} size={18} />
                    <span className="provider-copy">
                      <strong>{label}</strong>
                      {repository && repository !== label && (
                        <span className="help">
                          {isLocal ? repository : `github.com/${repository}`}
                        </span>
                      )}
                    </span>
                  </CheckboxField>
                  {needsTrust && (
                    <button
                      type="button"
                      className="textbtn provider-trust"
                      title="Templates using this provider cannot launch until its repository is trusted"
                      disabled={locked}
                      onClick={() => onTrustProvider(provider)}
                    >
                      {trusting === provider.repository ? (
                        <>
                          <span className="spinner" /> Trusting…
                        </>
                      ) : (
                        <>
                          <Icon name="shield" size={14} /> Trust provider
                        </>
                      )}
                    </button>
                  )}
                  <span className="badge pill provider-version">
                    {checked
                      ? isLocal
                        ? "Local"
                        : provider.reference.trim() || "Latest release"
                      : "Off"}
                  </span>
                  <button
                    type="button"
                    className="btn small provider-refresh"
                    disabled={locked || !checked}
                    onClick={() => onFetchFresh(provider)}
                  >
                    {fetching ? (
                      <>
                        <span className="spinner" /> {isLocal ? "Scanning…" : "Fetching…"}
                      </>
                    ) : (
                      <>
                        <Icon name="refresh" size={16} />{" "}
                        {isLocal ? "Rescan folder" : "Fetch fresh kits"}
                      </>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {!loading && providers && enabled.length === 0 && (
          <div className="note">
            <p>
              {providers.length
                ? "All providers are turned off. Turn one on to continue."
                : "No providers are set up yet. Add one in Settings → Kit providers."}
            </p>
          </div>
        )}
        {!loading && !providers && (
          <p className="help">
            Your providers could not be loaded. Try again above, or review them in Settings → Kit
            providers.
          </p>
        )}
      </div>
      <div className="actionbar">
        <button
          type="button"
          className="btn primary"
          disabled={locked || !enabled.length}
          onClick={onNext}
        >
          {discovering ? (
            <>
              <span className="spinner" /> Loading kits…
            </>
          ) : (
            <>
              Next <Icon name="arrow" size={16} />
            </>
          )}
        </button>
      </div>
    </>
  );
}
