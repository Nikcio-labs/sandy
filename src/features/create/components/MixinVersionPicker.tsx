import { useId, useState } from "react";
import type { Provider } from "../../../domain/catalog";
import { discoverKits, providerVersions } from "../../../domain/catalog";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import type { KitOption } from "../kit";
import { isCompatibleMixin, sameMixin } from "../kit";
import { displayText } from "../../../common/lib/displayText";

type TagState = { values: string[]; loading: boolean; loaded: boolean };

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
  return commit ? `commit ${commit.slice(0, 7)}` : kit.source;
}

export function MixinVersionPicker({
  kit,
  agent,
  provider,
  configured,
  providerLabel,
  onReplace,
}: {
  kit: KitOption;
  agent: KitOption;
  provider: Provider | undefined;
  configured: KitOption | null;
  providerLabel: (providerId: string) => string;
  onReplace: (next: KitOption) => void;
}) {
  const id = useId();
  const mounted = useMountedRef();
  const [tags, setTags] = useState<TagState>({ values: [], loading: false, loaded: false });
  const [tag, setTag] = useState("");
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const configuredVersion =
    configured && configured.source !== kit.source && isCompatibleMixin(configured, agent)
      ? configured
      : null;

  const loadTags = async () => {
    if (!provider || tags.loading) return;
    setError(null);
    setTags((previous) => ({ ...previous, loading: true }));
    try {
      const result = await providerVersions(provider, true);
      if (!mounted.current) return;
      const values = [...new Set(result.map((value) => value.trim()).filter(Boolean))];
      setTags({ values, loading: false, loaded: true });
      setTag((previous) => (values.includes(previous) ? previous : (values[0] ?? "")));
      if (!values.length) setError("No releases were found for this provider.");
    } catch (failure) {
      if (!mounted.current) return;
      setTags({ values: [], loading: false, loaded: true });
      setError(String(failure));
    }
  };

  const apply = async () => {
    if (!provider || !tag || applying) return;
    setApplying(true);
    setError(null);
    try {
      const catalog = await discoverKits([{ ...provider, reference: tag }], true);
      if (!mounted.current) return;
      const candidate = catalog.kits.find(
        (item) => sameMixin(item, kit) && isCompatibleMixin(item, agent),
      );
      if (candidate) {
        onReplace(candidate);
        return;
      }
      const sameMixinOnly = catalog.kits.find((item) => sameMixin(item, kit));
      const reason = sameMixinOnly
        ? `Release ${displayText(tag)} of ${displayText(kit.name)} is not compatible with ${displayText(agent.name)}.`
        : `Release ${displayText(tag)} does not include ${displayText(kit.name)}.`;
      setError(`${reason}${catalog.warnings.length ? ` ${catalog.warnings.join(" ")}` : ""}`);
    } catch (failure) {
      if (mounted.current) setError(String(failure));
    } finally {
      if (mounted.current) setApplying(false);
    }
  };

  if (!provider || !provider.enabled) {
    return (
      <p className="help">
        Versions can’t be changed because this tool’s provider is not available. Add it in
        Settings → Kit providers, then return to Providers and choose Next again.
      </p>
    );
  }

  const loadError = error !== null && tags.values.length === 0;

  return (
    <div className="mixin-version">
      {configuredVersion && (
        <div className="mixin-update">
          <span className="help">This provider’s configured release is different.</span>
          <button
            type="button"
            className="textbtn"
            disabled={applying}
            onClick={() => onReplace(configuredVersion)}
          >
            Update to {displayText(mixinVersionLabel(configuredVersion))}
          </button>
        </div>
      )}
      <details
        className="mixin-version-details"
        onToggle={(event) => {
          if (event.currentTarget.open && !tags.loaded && !tags.loading) void loadTags();
        }}
      >
        <summary>Change version</summary>
        <div className="mixin-version-body">
          <p className="help">
            Optional: choose a release from {displayText(providerLabel(provider.id))}. Applying it
            checks that the tool still fits {displayText(agent.name)}; otherwise the current version
            stays.
          </p>
          {tags.loading && (
            <p className="statusline" role="status">
              <span className="spinner" /> Loading releases…
            </p>
          )}
          {loadError && (
            <>
              <div className="inline-error" role="alert">
                <strong>Couldn’t load releases.</strong> {error}
                <span> Check the source in Settings → Kit providers, then try again.</span>
              </div>
              <button type="button" className="textbtn" onClick={() => void loadTags()}>
                Try again
              </button>
            </>
          )}
          {tags.values.length > 0 && (
            <>
              <div className="mixin-version-controls">
                <label className="field" htmlFor={`${id}-release`}>
                  Release
                  <select
                    id={`${id}-release`}
                    value={tag}
                    disabled={applying}
                    onChange={(event) => {
                      setTag(event.target.value);
                      setError(null);
                    }}
                  >
                    {tags.values.map((value) => (
                      <option key={value} value={value}>
                        {displayText(value)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn primary"
                  disabled={!tag || applying}
                  onClick={() => void apply()}
                >
                  {applying ? (
                    <>
                      <span className="spinner" /> Applying…
                    </>
                  ) : (
                    "Apply version"
                  )}
                </button>
              </div>
              {error && (
                <div className="inline-error" role="alert">
                  <strong>Couldn’t change version.</strong> {error}
                  <span> The current selection is unchanged.</span>
                </div>
              )}
            </>
          )}
        </div>
      </details>
    </div>
  );
}
