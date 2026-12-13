import { useCallback, useEffect, useRef, useState } from "react";
import type { Provider } from "../../../domain/catalog";
import { discoverKits, providerVersions } from "../../../domain/catalog";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import type { KitOption } from "../kit";
import { isCompatibleMixin, kitLabel, sameMixin } from "../kit";

export interface ProviderVersionState {
  values: string[];
  loading: boolean;
  loaded: boolean;
  error: string | null;
}

const EMPTY_VERSION_STATE: ProviderVersionState = {
  values: [],
  loading: false,
  loaded: false,
  error: null,
};

const isLocalKitSource = (source: string) =>
  /^(\/|\\\\|[a-zA-Z]:[\\/]|\.\.?[\\/])/.test(source.trim());

/**
 * Older templates only carry a source, so fall back to its commit. Discovery
 * can still label the exact pinned commit when the configured release points
 * at the same source.
 */
export function mixinVersionLabel(kit: KitOption, known: readonly KitOption[] = []): string {
  const discovered = known.find(
    (candidate) => candidate.source === kit.source && candidate.reference,
  )?.reference;
  const reference = kit.reference || discovered;
  if (reference) return reference;
  const commit = /#ref=([0-9a-f]{7,40})/i.exec(kit.source)?.[1];
  if (commit) return `commit ${commit.slice(0, 7)}`;
  if (isLocalKitSource(kit.source)) return "Local";
  return kit.source;
}

export function configuredMixinUpdate(
  kit: KitOption,
  agent: KitOption,
  configured: KitOption | null,
): KitOption | null {
  return configured && configured.source !== kit.source && isCompatibleMixin(configured, agent)
    ? configured
    : null;
}

/**
 * Loads release tags once per enabled provider that has selected mixins,
 * using the cache-first backend path so inline version dropdowns populate
 * without repeating requests across cards.
 */
export function useProviderVersions(providers: Provider[], mixins: KitOption[]) {
  const mounted = useMountedRef();
  const [byProvider, setByProvider] = useState<Record<string, ProviderVersionState>>({});
  const inFlight = useRef(new Set<string>());
  const requested = useRef(new Set<string>());

  const load = useCallback(
    async (provider: Provider, refresh = false) => {
      if (!provider.enabled || provider.kind === "local" || inFlight.current.has(provider.id)) {
        return;
      }
      inFlight.current.add(provider.id);
      requested.current.add(provider.id);
      setByProvider((previous) => ({
        ...previous,
        [provider.id]: {
          ...(previous[provider.id] ?? EMPTY_VERSION_STATE),
          loading: true,
          error: null,
        },
      }));
      try {
        const result = await providerVersions(provider, refresh);
        if (!mounted.current) return;
        const values = [...new Set(result.map((value) => value.trim()).filter(Boolean))];
        setByProvider((previous) => ({
          ...previous,
          [provider.id]: {
            values,
            loading: false,
            loaded: true,
            error: values.length ? null : "No releases were found for this provider.",
          },
        }));
      } catch (failure) {
        if (!mounted.current) return;
        setByProvider((previous) => ({
          ...previous,
          [provider.id]: {
            values: previous[provider.id]?.values ?? [],
            loading: false,
            loaded: true,
            error: String(failure),
          },
        }));
      } finally {
        inFlight.current.delete(provider.id);
      }
    },
    [mounted],
  );

  useEffect(() => {
    const neededProviderIds = new Set(mixins.map((kit) => kit.providerId));
    for (const provider of providers) {
      if (!provider.enabled || provider.kind === "local" || !neededProviderIds.has(provider.id)) {
        continue;
      }
      if (requested.current.has(provider.id)) continue;
      void load(provider, false);
    }
  }, [providers, mixins, load]);

  return {
    getState: (providerId: string): ProviderVersionState =>
      byProvider[providerId] ?? EMPTY_VERSION_STATE,
    reload: load,
  };
}

export function useMixinVersionSwitch({
  kit,
  agent,
  provider,
  configured,
  currentVersion,
  versionState,
  onReloadVersions,
  onReplace,
}: {
  kit: KitOption;
  agent: KitOption;
  provider: Provider | undefined;
  configured: KitOption | null;
  currentVersion: string;
  versionState: ProviderVersionState;
  onReloadVersions: (provider: Provider, refresh?: boolean) => Promise<void>;
  onReplace: (next: KitOption) => void;
}) {
  const mounted = useMountedRef();
  const [applyingTag, setApplyingTag] = useState<string | null>(null);
  const [switchFailure, setSwitchFailure] = useState<{ source: string; message: string } | null>(
    null,
  );
  const [interacted, setInteracted] = useState(false);

  const switchError = switchFailure?.source === kit.source ? switchFailure.message : null;

  const configuredUpdate = configuredMixinUpdate(kit, agent, configured);
  const canChange = Boolean(provider && provider.enabled && provider.kind !== "local");

  const options: string[] = [];
  const pushOption = (value: string | null | undefined) => {
    if (value && !options.includes(value)) options.push(value);
  };
  if (configuredUpdate) pushOption(mixinVersionLabel(configuredUpdate));
  for (const tag of versionState.values) pushOption(tag);
  if (!options.includes(currentVersion)) options.unshift(currentVersion);

  const onInteract = () => {
    setInteracted(true);
    if (provider && provider.enabled && !versionState.loading && (!versionState.loaded || versionState.error)) {
      void onReloadVersions(provider, Boolean(versionState.error));
    }
  };

  const selectVersion = async (nextTag: string) => {
    if (!provider || !provider.enabled || !nextTag || nextTag === currentVersion || applyingTag) {
      return;
    }
    setInteracted(true);
    setSwitchFailure(null);
    if (configuredUpdate && mixinVersionLabel(configuredUpdate) === nextTag) {
      onReplace(configuredUpdate);
      return;
    }
    setApplyingTag(nextTag);
    try {
      const catalog = await discoverKits([{ ...provider, reference: nextTag }]);
      if (!mounted.current) return;
      const candidate = catalog.kits.find(
        (item) => sameMixin(item, kit) && isCompatibleMixin(item, agent),
      );
      if (candidate) {
        onReplace(candidate);
        return;
      }
      const sameMixinOnly = catalog.kits.find((item) => sameMixin(item, kit));
      const label = kitLabel(kit);
      const reason = sameMixinOnly
        ? `Release ${nextTag} of ${label} is not compatible with ${agent.name}.`
        : `Release ${nextTag} does not include ${label}.`;
      setSwitchFailure({
        source: kit.source,
        message: `${reason}${catalog.warnings.length ? ` ${catalog.warnings.join(" ")}` : ""}`,
      });
    } catch (failure) {
      if (mounted.current) setSwitchFailure({ source: kit.source, message: String(failure) });
    } finally {
      if (mounted.current) setApplyingTag(null);
    }
  };

  const loadError =
    interacted && versionState.error !== null && versionState.values.length === 0
      ? versionState.error
      : null;

  return {
    canChange,
    options,
    applying: applyingTag !== null,
    selectedValue: applyingTag ?? currentVersion,
    configuredUpdate,
    switchError,
    loadError,
    clearSwitchError: () => setSwitchFailure(null),
    onInteract,
    selectVersion,
    retryLoad: () => {
      if (provider && provider.enabled) void onReloadVersions(provider, true);
    },
  };
}
