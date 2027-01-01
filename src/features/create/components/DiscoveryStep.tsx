import type { ReactElement } from "react";
import { Spinner } from "../../../common/components/Progress";
import { Banner } from "../../../common/components/Banner";
import { Button } from "../../../common/components/Button";
import { Badge } from "../../../common/components/Badge";
import type { Provider } from "../../../domain/catalog";
import Icon from "../../../common/components/Icon";
import { CheckboxField } from "../../../common/components/CheckboxField";
import {
  providerTrustStatus,
  type TrustedProviderList,
} from "../../../common/lib/providerSources";

const repositoryName = (repository: string) =>
  repository
    .trim()
    .replace(/\/$/, "")
    .replace(/^https:\/\/github\.com\//, "")
    .replace(/\.git$/, "");

/** The row's trust cell. An unreadable list shows its reason and a retry instead of a trust action, because whether this provider needs trust is unknown until the list is read. */
function TrustControl({
  provider,
  trust,
  trusting,
  locked,
  onTrust,
  onRetry,
}: {
  provider: Provider;
  trust: TrustedProviderList;
  trusting: string | null;
  locked: boolean;
  onTrust: (provider: Provider) => void;
  onRetry: () => void;
}): ReactElement | null {
  const status = providerTrustStatus(provider.repository, provider.kind, trust);
  const readError = trust.status === "unreadable" ? trust.error : null;
  switch (status) {
    case "trusted":
    case "not-applicable":
      return null;
    case "checking":
      return (
        <span className="provider-trust-state" role="status">
          <Spinner /> Checking trusted providers…
        </span>
      );
    case "unreadable":
      return (
        <span className="provider-trust-state" role="alert" title={readError ?? undefined}>
          Couldn’t read the trusted providers.
          <Button variant="text" disabled={locked} onClick={onRetry}>
            Try again
          </Button>
        </span>
      );
    case "needs-trust":
      return (
        <Button
          variant="text" className="provider-trust"
          title="Templates using this provider cannot launch until its repository is trusted"
          disabled={locked}
          onClick={() => onTrust(provider)}
        >
          {trusting === provider.repository ? (
            <>
              <Spinner /> Trusting…
            </>
          ) : (
            <>
              <Icon name="shield" size={14} /> Trust provider
            </>
          )}
        </Button>
      );
  }
}

/** Step 1's provider selection and discovery actions. Toggles start from the saved Settings state and only affect this wizard; discovery and per-provider refreshes read exactly the selected sources. */
export function DiscoveryStep({
  providers,
  selection,
  trust,
  trusting,
  loading,
  busy,
  discovering,
  freshProvider,
  onToggleProvider,
  onTrustProvider,
  onRetryTrust,
  onFetchFresh,
  onNext,
}: {
  providers: Provider[] | null;
  selection: Record<string, boolean>;
  trust: TrustedProviderList;
  trusting: string | null;
  loading: boolean;
  busy: boolean;
  discovering: boolean;
  freshProvider: string | null;
  onToggleProvider: (providerId: string, enabled: boolean) => void;
  onTrustProvider: (provider: Provider) => void;
  onRetryTrust: () => void;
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
            <Spinner /> Loading your providers…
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
                  {checked && (
                    <TrustControl
                      provider={provider}
                      trust={trust}
                      trusting={trusting}
                      locked={locked}
                      onTrust={onTrustProvider}
                      onRetry={onRetryTrust}
                    />
                  )}
                  <Badge variant="pill" className="provider-version">
                    {checked
                      ? isLocal
                        ? "Local"
                        : provider.reference.trim() || "Latest release"
                      : "Off"}
                  </Badge>
                  <Button
                    size="small" className="provider-refresh"
                    disabled={locked || !checked}
                    onClick={() => onFetchFresh(provider)}
                  >
                    {fetching ? (
                      <>
                        <Spinner /> {isLocal ? "Scanning…" : "Fetching…"}
                      </>
                    ) : (
                      <>
                        <Icon name="refresh" size={16} />{" "}
                        {isLocal ? "Rescan folder" : "Fetch fresh kits"}
                      </>
                    )}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {!loading && providers && enabled.length === 0 && (
          <Banner variant="note">
            <p>
              {providers.length
                ? "All providers are turned off. Turn one on to continue."
                : "No providers are set up yet. Add one in Settings → Kit providers."}
            </p>
          </Banner>
        )}
        {!loading && !providers && (
          <p className="help">
            Your providers could not be loaded. Try again above, or review them in Settings → Kit
            providers.
          </p>
        )}
      </div>
      <div className="actionbar">
        <Button
          variant="primary"
          disabled={locked || !enabled.length}
          onClick={onNext}
        >
          {discovering ? (
            <>
              <Spinner /> Loading kits…
            </>
          ) : (
            <>
              Next <Icon name="arrow" size={16} />
            </>
          )}
        </Button>
      </div>
    </>
  );
}
