import Icon from "../../../common/components/Icon";

export function DiscoveryStep({
  providers,
  busy,
  onDiscover,
  onDiscoverRefresh,
}: {
  providers: { enabled: boolean }[];
  busy: boolean;
  onDiscover: () => void;
  onDiscoverRefresh: () => void;
}) {
  return (
    <div className="actionbar">
      <button
        type="button"
        className="btn primary"
        disabled={busy || !providers.some((provider) => provider.enabled)}
        onClick={onDiscover}
      >
        {busy ? (
          <>
            <span className="spinner" /> Discovering kits…
          </>
        ) : (
          <>
            Discover kits <Icon name="arrow" size={16} />
          </>
        )}
      </button>
      <button type="button" className="btn" disabled={busy} onClick={onDiscoverRefresh}>
        <Icon name="refresh" size={16} /> Fetch fresh from sources
      </button>
      <span className="help">
        Discovery reuses the last result for these sources without calling GitHub. Use Fetch fresh
        to bypass that cache. Save provider changes before discovering kits.
      </span>
    </div>
  );
}
