import { useCallback, useEffect, useState } from "react";
import { trustSource, trustedSources } from "../../domain/settings";

/**
 * The sandbox's `kit.allowedSources` trust list. Provider enablement controls
 * discovery only; this list is what launch checks, so enabling a provider that
 * is missing here offers an explicit trust action instead of rewriting policy
 * behind the user's back.
 */
export function useTrustedProviders() {
  const [trusted, setTrusted] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [trusting, setTrusting] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    trustedSources()
      .then((result) => {
        if (!active) return;
        setTrusted(result);
        setError(null);
      })
      .catch((failure) => {
        // An unreadable trust list is not "nothing trusted": leave it unknown
        // so no row claims to be trusted or untrusted.
        if (active) {
          setTrusted(null);
          setError(String(failure));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revision]);

  const trust = useCallback(
    async (repository: string) => {
      if (trusting !== null) return null;
      setTrusting(repository);
      setError(null);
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
    trusted,
    loading,
    trusting,
    error,
    trust,
    reload: () => setRevision((value) => value + 1),
  };
}
