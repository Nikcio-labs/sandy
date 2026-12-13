import { useId, useLayoutEffect, useRef, useState } from "react";
import type { Provider } from "../../../domain/catalog";
import type { KitArguments, KitOption } from "../kit";
import { sameMixin } from "../kit";
import Icon from "../../../common/components/Icon";
import { SearchField } from "../../../common/components/SearchField";
import { KitDetails } from "./KitDetails";
import { KitInputs } from "./KitInputs";
import { MixinVersionPicker, mixinVersionLabel } from "./MixinVersionPicker";

export function MixinStep({
  agent,
  editing,
  inputValid,
  providers,
  compatible,
  matchingMixins,
  mixinGroups,
  mixins,
  values,
  search,
  onSearch,
  providerFilter,
  onProviderFilter,
  providerLabel,
  onToggleMixin,
  onRemoveMixin,
  onReplaceMixin,
  onArgumentChange,
  onBack,
  onContinue,
}: {
  agent: KitOption;
  editing: boolean;
  inputValid: boolean;
  providers: Provider[];
  compatible: KitOption[];
  matchingMixins: KitOption[];
  mixinGroups: string[];
  mixins: KitOption[];
  values: KitArguments;
  search: string;
  onSearch: (value: string) => void;
  providerFilter: string;
  onProviderFilter: (value: string) => void;
  providerLabel: (providerId: string) => string;
  onToggleMixin: (kit: KitOption, checked: boolean) => void;
  onRemoveMixin: (kit: KitOption) => void;
  onReplaceMixin: (oldKit: KitOption, nextKit: KitOption) => void;
  onArgumentChange: (kitId: string, argument: string, value: string) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const id = useId();
  const selectedKits = [agent, ...mixins];
  const [configure, setConfigure] = useState(editing && mixins.length > 0);
  const canConfigure = mixins.length > 0 || agent.arguments.length > 0;
  const configuring = configure && canConfigure;
  const title = useRef<HTMLHeadingElement>(null);
  const previousMode = useRef(configuring);
  useLayoutEffect(() => {
    if (previousMode.current === configuring) return;
    previousMode.current = configuring;
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView({ block: "start" });
  }, [configuring]);
  // An older saved pin and the configured release share a single option card.
  const groups = matchingMixins.filter(
    (kit, index) => matchingMixins.findIndex((other) => sameMixin(kit, other)) === index,
  );
  const sourceProviders = [...new Set(compatible.map((kit) => kit.providerId))];
  const showProviderFilter = sourceProviders.length > 1;
  const configuredVersion = (kit: KitOption) =>
    compatible.find((candidate) => sameMixin(candidate, kit)) ?? null;

  const cards = (items: KitOption[]) =>
    items.map((kit) => {
      const selected = mixins.find((item) => sameMixin(item, kit));
      const current = selected ?? kit;
      const duplicateName =
        !selected &&
        (agent.name === current.name || mixins.some((item) => item.name === current.name));
      const version = mixinVersionLabel(current, compatible);
      return (
        <label className={`option ${selected ? "selected" : ""}`} key={kit.id}>
          <input
            type="checkbox"
            checked={Boolean(selected)}
            disabled={duplicateName}
            onChange={(event) => onToggleMixin(current, event.target.checked)}
          />
          <KitDetails kit={current} />
          {!current.reference && <span className="help">Version: {version}</span>}
          {duplicateName && (
            <span className="help">Another tool with this name is already selected.</span>
          )}
        </label>
      );
    });

  return (
    <form
      className="panel catalog-panel"
      onSubmit={(event) => {
        event.preventDefault();
        if (!inputValid && !configuring) {
          setConfigure(true);
        } else onContinue();
      }}
    >
      <div className="sectionhead">
        <div>
          <h2 ref={title} tabIndex={-1}>
            {configuring ? "Configure tools" : "Add optional tools"}
          </h2>
          <p className="help intro">
            {configuring
              ? "Check versions and inputs before continuing."
              : `Choose tools for ${agent.name}, or continue without extras.`}
          </p>
        </div>
      </div>
      {configuring && mixins.length > 0 && (
        <div className="catalog-selected">
          <h3>Selected tools · applied in this order</h3>
          <ol className="mixin-selected">
            {mixins.map((kit) => {
              const version = mixinVersionLabel(kit, compatible);
              return (
                <li key={kit.id}>
                  <div className="mixin-selected-card">
                    <div className="mixin-selected-head">
                      <strong>{kit.name}</strong>
                      <span className="mixin-current" title={kit.source}>
                        Current version: {version}
                      </span>
                      <button
                        type="button"
                        className="textbtn"
                        onClick={() => {
                          onRemoveMixin(kit);
                          if (mixins.length === 1 && !agent.arguments.length) setConfigure(false);
                        }}
                        aria-label={`Remove ${kit.name}`}
                      >
                        Remove
                      </button>
                    </div>
                    <MixinVersionPicker
                      kit={kit}
                      agent={agent}
                      provider={providers.find((provider) => provider.id === kit.providerId)}
                      configured={configuredVersion(kit)}
                      providerLabel={providerLabel}
                      onReplace={(next) => onReplaceMixin(kit, next)}
                    />
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      {!configuring && (
        <>
          <SearchField
            id={`${id}-mixin-search`}
            value={search}
            onChange={onSearch}
            placeholder="Search optional tools…"
            label="Search optional tools"
            wide
          />
          {showProviderFilter && (
            <label className="field" htmlFor={`${id}-provider-filter`}>
              Provider
              <select
                id={`${id}-provider-filter`}
                value={providerFilter}
                onChange={(event) => onProviderFilter(event.target.value)}
              >
                <option value="">All providers</option>
                {sourceProviders.map((providerId) => (
                  <option key={providerId} value={providerId}>
                    {providerLabel(providerId)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!showProviderFilter ? (
            <div className="options">{cards(groups)}</div>
          ) : (
            mixinGroups.map((providerId) => {
              const items = groups.filter((group) => group.providerId === providerId);
              return (
                items.length > 0 && (
                  <fieldset className="catalog-unframed catalog-choice-group" key={providerId}>
                    <legend>{providerLabel(providerId)}</legend>
                    <div className="options">{cards(items)}</div>
                  </fieldset>
                )
              );
            })
          )}
          {!groups.length && (
            <div className="note">
              <p>
                {compatible.length
                  ? "No optional tools match these filters."
                  : `No optional tools are available for ${agent.name}. You can continue without them.`}
              </p>
              {(search || (showProviderFilter && providerFilter)) && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    onSearch("");
                    onProviderFilter("");
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
          )}
        </>
      )}
      {configuring && (
        <KitInputs
          kits={selectedKits}
          values={values}
          disabled={false}
          onChange={onArgumentChange}
        />
      )}
      <div className="actionbar">
        <button type="button" className="btn wizard-back" onClick={onBack}>
          Back
        </button>
        {canConfigure && (inputValid || configuring) && (
          <button type="button" className="btn" onClick={() => setConfigure(!configuring)}>
            {configuring
              ? "Browse tools"
              : mixins.length
                ? `Configure tools (${mixins.length})`
                : "Configure agent"}
          </button>
        )}
        <button type="submit" className="btn primary">
          {!inputValid && !configuring ? "Complete required inputs" : "Project details"}{" "}
          <Icon name="arrow" size={16} />
        </button>
      </div>
    </form>
  );
}
