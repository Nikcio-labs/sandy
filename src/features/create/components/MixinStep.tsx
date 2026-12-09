import { useId } from "react";
import type { KitArguments, KitOption } from "../../../lib/kit";
import type { MixinUpdates } from "../../../lib/kit";
import Icon from "../../../common/components/Icon";
import { SearchField } from "../../../common/components/SearchField";
import { KitDetails } from "./KitDetails";
import { KitInputs } from "./KitInputs";

export function MixinStep({
  agent,
  compatible,
  matchingMixins,
  mixinGroups,
  mixins,
  mixinUpdates,
  values,
  search,
  onSearch,
  providerFilter,
  onProviderFilter,
  providerLabel,
  onToggleMixin,
  onRemoveMixin,
  onArgumentChange,
  onBack,
  onContinue,
}: {
  agent: KitOption;
  compatible: KitOption[];
  matchingMixins: KitOption[];
  mixinGroups: string[];
  mixins: KitOption[];
  /** What opening the template changed about the saved mixin selections. */
  mixinUpdates: MixinUpdates | null;
  values: KitArguments;
  search: string;
  onSearch: (value: string) => void;
  providerFilter: string;
  onProviderFilter: (value: string) => void;
  providerLabel: (providerId: string) => string;
  onToggleMixin: (kit: KitOption, checked: boolean) => void;
  onRemoveMixin: (kit: KitOption) => void;
  onArgumentChange: (kitId: string, argument: string, value: string) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const id = useId();
  const selectedKits = [agent, ...mixins];
  // The note describes what opening the template did; once the user removes
  // an upgraded or missing mixin (or an agent change drops it), it no longer
  // applies to the current selection.
  const selectedIds = new Set(mixins.map((kit) => kit.id));
  const upgraded = (mixinUpdates?.upgraded ?? []).filter((update) => selectedIds.has(update.id));
  const missing = (mixinUpdates?.missing ?? []).filter((update) => selectedIds.has(update.id));
  return (
    <form
      className="panel catalog-panel"
      onSubmit={(event) => {
        event.preventDefault();
        onContinue();
      }}
    >
      <div className="sectionhead">
        <div>
          <h2>Make it your own</h2>
          <p className="help intro">
            Showing only kit v{agent.schema_version} mixins compatible with {agent.name}, including
            each mixin’s required agent.
          </p>
        </div>
        <span className="badge pill">{mixins.length} selected</span>
      </div>
      {(upgraded.length > 0 || missing.length > 0) && (
        <div className="note" role="status">
          {upgraded.length > 0 && (
            <p>
              This template was opened with its mixins updated to the newest discovered versions:{" "}
              {upgraded.map((update) => update.name).join(", ")}. Check their inputs below before
              saving.
            </p>
          )}
          {missing.length > 0 && (
            <p>
              These mixins are no longer in your kit sources:{" "}
              {[...new Set(missing.map((update) => update.name))].join(", ")}. Pick a replacement
              below, or remove {missing.length === 1 ? "it" : "them"} from the selected list.
            </p>
          )}
        </div>
      )}
      <SearchField
        id={`${id}-mixin-search`}
        value={search}
        onChange={onSearch}
        placeholder="Search compatible mixins…"
        label="Search mixins"
        wide
      />
      <label className="field" htmlFor={`${id}-provider-filter`}>
        Group by provider
        <select
          id={`${id}-provider-filter`}
          value={providerFilter}
          onChange={(event) => onProviderFilter(event.target.value)}
        >
          <option value="">All providers</option>
          {[...new Set(compatible.map((kit) => kit.provider_id))].map((providerId) => (
            <option key={providerId} value={providerId}>
              {providerLabel(providerId)}
            </option>
          ))}
        </select>
      </label>
      {mixinGroups.map((providerId) => (
        <fieldset className="catalog-unframed catalog-choice-group" key={providerId}>
          <legend>{providerLabel(providerId)}</legend>
          <div className="options">
            {matchingMixins
              .filter((kit) => kit.provider_id === providerId)
              .map((kit) => {
                const selected = mixins.some((item) => item.id === kit.id);
                const duplicateName =
                  !selected &&
                  (agent.name === kit.name || mixins.some((item) => item.name === kit.name));
                return (
                  <label className={`option ${selected ? "selected" : ""}`} key={kit.id}>
                    <input
                      type="checkbox"
                      checked={selected}
                      disabled={duplicateName}
                      onChange={(event) => onToggleMixin(kit, event.target.checked)}
                    />
                    <KitDetails kit={kit} />
                    {duplicateName && (
                      <span className="help">Another kit with this name is already selected.</span>
                    )}
                  </label>
                );
              })}
          </div>
        </fieldset>
      ))}
      {!matchingMixins.length && (
        <div className="note">
          <p>
            {compatible.length
              ? "No mixins match these filters."
              : "No compatible mixins were discovered. You can continue with the selected agent or workload alone."}
          </p>
          {(search || providerFilter) && (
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
      {mixins.length > 0 && (
        <div className="catalog-selected">
          <h3>Selected mixins · applied in this order</h3>
          <ol>
            {mixins.map((kit) => (
              <li key={kit.id}>
                <span>
                  {kit.name}
                  {upgraded.some((update) => update.id === kit.id) && (
                    <>
                      {" "}
                      <span className="badge pill">Updated</span>
                    </>
                  )}
                </span>
                <button
                  type="button"
                  className="textbtn"
                  onClick={() => onRemoveMixin(kit)}
                  aria-label={`Remove ${kit.name}`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
      <KitInputs kits={selectedKits} values={values} disabled={false} onChange={onArgumentChange} />
      <div className="actionbar">
        <button type="button" className="btn" onClick={onBack}>
          Back
        </button>
        <button type="submit" className="btn primary">
          Project details <Icon name="arrow" size={16} />
        </button>
      </div>
    </form>
  );
}
