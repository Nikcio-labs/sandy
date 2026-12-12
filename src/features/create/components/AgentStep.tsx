import { useId } from "react";
import type { KitOption } from "../../../domain/catalog";
import Icon from "../../../common/components/Icon";
import InfoTip from "../../../common/components/InfoTip";
import { SearchField } from "../../../common/components/SearchField";
import { isRecommendedAgent } from "../kit";
import { displayText } from "../../../common/lib/displayText";

const SHELL_RECOMMENDATION =
  "Shell is recommended because it gives you the most freedom to choose the exact tools for your environment.";

export function AgentStep({
  agents,
  agent,
  search,
  onSearch,
  onSelect,
  onBack,
  onContinue,
  onReviewSources,
  providerLabel,
}: {
  agents: KitOption[];
  agent: KitOption | null;
  search: string;
  onSearch: (value: string) => void;
  onSelect: (kit: KitOption) => void;
  onBack: () => void;
  onContinue: () => void;
  onReviewSources: () => void;
  /** Provider attribution keeps two providers' otherwise identical kits distinct. */
  providerLabel: (providerId: string) => string;
}) {
  const id = useId();
  return (
    <div className="panel catalog-panel">
      <h2>Choose an agent or workload</h2>
      <p className="help intro">
        Pick the assistant or project environment you want to start from. You can add optional
        extras next.
      </p>
      <SearchField
        id={`${id}-agent-search`}
        value={search}
        onChange={onSearch}
        placeholder="Search agents and workloads…"
        label="Search agents and workloads"
        wide
      />
      {agents.length > 0 && (
        <fieldset className="catalog-unframed catalog-choice-group">
          <legend className="sr-only">Choose an agent or workload</legend>
          <div className="options">
            {agents.map((kit) => (
              <label className={`option ${agent?.id === kit.id ? "selected" : ""}`} key={kit.id}>
                <input
                  type="radio"
                  name={`${id}-agent`}
                  value={kit.id}
                  checked={agent?.id === kit.id}
                  onChange={() => onSelect(kit)}
                />
                <span className="option-body">
                  <span className="option-title">
                    <strong>{displayText(kit.name)}</strong>
                    {isRecommendedAgent(kit) && <span className="badge green">Recommended</span>}
                    <span className="badge violet">
                      {kit.kind === "workload" ? "Workload" : "Agent"}
                      {kit.reference && ` · ${displayText(kit.reference)}`}
                    </span>
                    <span
                      className="badge provider-attribution"
                      title={displayText(providerLabel(kit.providerId))}
                    >
                      {displayText(providerLabel(kit.providerId))}
                    </span>
                  </span>
                  <span className="help intro">
                    {kit.description ? displayText(kit.description) : "No description provided."}
                  </span>
                </span>
                {isRecommendedAgent(kit) && (
                  <InfoTip className="option-infotip" label={SHELL_RECOMMENDATION} />
                )}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {!agents.length && (
        <div className="note">
          <h3>
            {search ? "No matching agents or workloads" : "No agents or workloads were found"}
          </h3>
          <p>
            {search
              ? "Try a different search."
              : "Check your providers, then choose Next again to look for tools."}
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => (search ? onSearch("") : onReviewSources())}
          >
            {search ? "Clear search" : "Review providers"}
          </button>
        </div>
      )}
      <div className="actionbar">
        <button type="button" className="btn" onClick={onBack}>
          Back
        </button>
        <button type="button" className="btn primary" disabled={!agent} onClick={onContinue}>
          Choose mixins <Icon name="arrow" size={16} />
        </button>
      </div>
    </div>
  );
}
