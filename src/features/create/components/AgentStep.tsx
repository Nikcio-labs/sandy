import { useId } from "react";
import { Badge } from "../../../common/components/Badge";
import { Banner } from "../../../common/components/Banner";
import { Button } from "../../../common/components/Button";
import { Panel } from "../../../common/components/Panel";
import type { KitOption } from "../../../domain/catalog";
import Icon from "../../../common/components/Icon";
import InfoTip from "../../../common/components/InfoTip";
import { OptionCard } from "../../../common/components/OptionCard";
import { SearchField } from "../../../common/components/SearchField";
import { isRecommendedAgent } from "../kit";
import { ActionBar, Fieldset } from "../../../common/components/ActionBar";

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
}: {
  agents: KitOption[];
  agent: KitOption | null;
  search: string;
  onSearch: (value: string) => void;
  onSelect: (kit: KitOption) => void;
  onBack: () => void;
  onContinue: () => void;
  onReviewSources: () => void;
}) {
  const id = useId();
  return (
    <Panel className="catalog-panel">
      <SearchField
        id={`${id}-agent-search`}
        value={search}
        onChange={onSearch}
        placeholder="Search agents and workloads…"
        label="Search agents and workloads"
        wide
      />
      {agents.length > 0 && (
        <Fieldset framed={false} className="mt-3.5 [&>legend]:mb-3 [&>legend]:text-body-sm [&>legend]:font-[650]">
          <legend className="sr-only">Choose an agent or workload</legend>
          <div className="options grid grid-cols-2 gap-3 max-narrow:grid-cols-1">
            {agents.map((kit) => (
              <OptionCard
                key={kit.id}
                type="radio"
                name={`${id}-agent`}
                value={kit.id}
                checked={agent?.id === kit.id}
                onChange={() => onSelect(kit)}
                className="has-[>.option-infotip]:[&_.option-title]:pr-6"
                trailing={
                  isRecommendedAgent(kit) ? (
                    <InfoTip
                      className="option-infotip absolute right-[13px] top-[13px]"
                      label={SHELL_RECOMMENDATION}
                    />
                  ) : undefined
                }
              >
                <span className="option-body flex min-w-0 flex-1 flex-col gap-2">
                  <span className="option-title flex flex-wrap items-center gap-2 text-body-sm font-semibold leading-normal [overflow-wrap:anywhere]">
                    <strong>{kit.name}</strong>
                    {isRecommendedAgent(kit) && <Badge variant="green">Recommended</Badge>}
                    <Badge variant="accent">
                      {kit.kind === "workload" ? "Workload" : "Agent"}
                      {kit.reference && ` · ${kit.reference}`}
                    </Badge>
                  </span>
                  <span className="help intro m-0 block text-body-sm font-normal leading-normal text-muted [overflow-wrap:anywhere]">
                    {kit.description || "No description provided."}
                  </span>
                </span>
              </OptionCard>
            ))}
          </div>
        </Fieldset>
      )}
      {!agents.length && (
        <Banner variant="note">
          <h2>
            {search ? "No matching agents or workloads" : "No agents or workloads were found"}
          </h2>
          <p>
            {search
              ? "Try a different search."
              : "Check your providers, then choose Next again to look for tools."}
          </p>
          <Button
            onClick={() => (search ? onSearch("") : onReviewSources())}
          >
            {search ? "Clear search" : "Review providers"}
          </Button>
        </Banner>
      )}
      <ActionBar>
        <Button className="wizard-back" onClick={onBack}>
          Back
        </Button>
        <Button variant="primary" disabled={!agent} onClick={onContinue}>
          Choose tools <Icon name="arrow" size={16} />
        </Button>
      </ActionBar>
    </Panel>
  );
}
