import { useCallback, useEffect, useState } from "react";
import { trustSource, trustedSources } from "../../domain/settings";
import type { TrustedProviderList } from "../lib/providerSources";

/**
 * The sandbox's `kit.allowedSources` trust list. Provider enablement controls
 * discovery only; this list is what launch checks, so enabling a provider that
 * is missing here offers an explicit trust action instead of rewriting policy
 * behind the user's back.
 */
export function useTrustedProviders() {
  const [list, setList] = useState<TrustedProviderList>({ status: "checking" });
  const [trusting, setTrusting] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setList({ status: "checking" });
    trustedSources()
      .then((prefixes) => {
        if (active) setList({ status: "ready", prefixes });
      })
      .catch((failure) => {
        // An unreadable trust list is not "nothing trusted": leave it unknown
        // so no row claims to be trusted or untrusted.
        if (active) setList({ status: "unreadable", error: String(failure) });
      });
    return () => {
      active = false;
    };
  }, [revision]);

  const trust = useCallback(
    async (repository: string) => {
      if (trusting !== null) return null;
      setTrusting(repository);
      try {
        const notice = await trustSource(repository);
        setRevision((value) => value + 1);
        return notice;
      } finally {
        setTrusting(null);
      }
    },
    [trusting],
  );

  return {
    list,
    trusting,
    trust,
    reload: () => setRevision((value) => value + 1),
  };
}
