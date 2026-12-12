import type { Provider } from "../../../domain/catalog";
import Icon from "../../../common/components/Icon";

const repositoryName = (repository: string) =>
  repository
    .trim()
    .replace(/\/$/, "")
    .replace(/^https:\/\/github\.com\//, "")
    .replace(/\.git$/, "");

/**
 * Step 1's read-only source list and discovery actions. Providers are managed
 * in Settings so the wizard cannot write configuration while assembling a
 * template; discovery reads exactly the saved sources shown here.
 */
export function DiscoveryStep({
  providers,
  loading,
  busy,
  discovering,
  onDiscover,
  onDiscoverRefresh,
}: {
  providers: Provider[] | null;
  loading: boolean;
  busy: boolean;
  discovering: boolean;
  onDiscover: () => void;
  onDiscoverRefresh: () => void;
}) {
  const enabled = providers?.filter((provider) => provider.enabled) ?? [];
  const disabled = (providers?.length ?? 0) - enabled.length;

  return (
    <>
      <div className="provider-sources" aria-busy={loading}>
        {loading && (
          <p className="statusline" role="status">
            <span className="spinner" /> Loading your kit sources…
          </p>
        )}
        {!loading && providers && providers.length > 0 && (
          <ul className="provider-list" aria-label="Saved kit sources">
            {providers.map((provider) => {
              const repository = repositoryName(provider.repository);
              const label = provider.label.trim() || repository || "Kit source";
              return (
                <li key={provider.id}>
                  <Icon name="globe" size={18} />
                  <span className="provider-copy">
                    <strong>{label}</strong>
                    {repository && repository !== label && (
                      <span className="help">github.com/{repository}</span>
                    )}
                  </span>
                  <span className="badge pill provider-version">
                    {provider.enabled ? provider.reference.trim() || "Latest release" : "Off"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {!loading && providers && enabled.length === 0 && (
          <div className="note">
            <p>
              {disabled ? "All kit sources are turned off." : "No kit sources are set up yet."} Add
              or enable one in Settings → Kit providers, then come back to discover kits.
            </p>
          </div>
        )}
        {!loading && !providers && (
          <p className="help">
            Your kit sources could not be loaded. Try again above, or review them in Settings → Kit
            providers.
          </p>
        )}
        {enabled.length > 0 && <p className="help">Sandy’s built-in agents are always included.</p>}
      </div>
      <div className="actionbar">
        <button
          type="button"
          className="btn primary"
          disabled={busy || !enabled.length}
          onClick={onDiscover}
        >
          {discovering ? (
            <>
              <span className="spinner" /> Discovering kits…
            </>
          ) : (
            <>
              Discover kits <Icon name="arrow" size={16} />
            </>
          )}
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy || !enabled.length}
          onClick={onDiscoverRefresh}
        >
          <Icon name="refresh" size={16} /> Fetch fresh kits
        </button>
      </div>
      <p className="help">
        Discover kits reuses the last result for these sources. Fetch fresh kits asks GitHub for new
        ones.
      </p>
    </>
  );
}
