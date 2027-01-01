import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { Badge } from "../../../common/components/Badge";
import { Button } from "../../../common/components/Button";
import { Panel } from "../../../common/components/Panel";
import type { McpServer } from "../../../domain/mcp";
import { McpCatalogDialog, serverMeta, statusLabel } from "../../mcp";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { OptionCard } from "../../../common/components/OptionCard";
import { ActionBar, HelpText } from "../../../common/components/ActionBar";

export function McpStep({
  servers,
  error,
  loading,
  selected,
  onToggle,
  onRefresh,
  onBack,
  onContinue,
}: {
  servers: McpServer[] | null;
  error: string | null;
  loading: boolean;
  selected: string[];
  onToggle: (name: string, checked: boolean) => void;
  onRefresh: () => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const id = useId();
  const [adding, setAdding] = useState(false);
  const saved = new Map(servers?.map((server) => [server.name, server]));
  const names = [...new Set([...saved.keys(), ...selected])];
  return (
    <Panel className="catalog-panel mcp-step">
      <section
        className="catalog-mcp mb-6 flex max-w-[760px] flex-col gap-2.5 [&_.help]:m-0 [&_.option-body]:gap-xs [&_.option]:items-center [&_.option]:px-3 [&_.option]:py-2.5 [&_.options]:grid-cols-[repeat(auto-fit,minmax(min(100%,210px),1fr))]"
        aria-labelledby={id}
        aria-busy={loading}
      >
        <div className="flex items-center gap-2 [&_.btn]:ml-auto">
          <h2 id={id} className="m-0 text-[15px] font-[650] tracking-[-0.1px]">
            MCP servers
          </h2>
          <Badge>{selected.length} selected</Badge>
          <Button size="small" onClick={() => setAdding(true)}>
            <Icon name="plus" size={14} /> Browse catalog
          </Button>
          <Button
            variant="icon"
            aria-label="Refresh servers"
            disabled={loading}
            onClick={onRefresh}
          >
            <Icon name="refresh" size={15} />
          </Button>
        </div>
        <HelpText>
          Choose tools to load in new sandboxes. Resuming a sandbox keeps its current servers.
        </HelpText>
        {error && (
          <ErrorBanner
            title="Couldn’t load saved servers."
            actionLabel="Try again"
            onAction={onRefresh}
          >
            <p>{error} Saved choices can still be removed.</p>
          </ErrorBanner>
        )}
        {loading && (
          <HelpText role="status">
            Loading servers…
          </HelpText>
        )}
        {!loading && !error && !names.length && (
          <HelpText>No servers on this computer yet.</HelpText>
        )}
        <div className="options grid grid-cols-2 gap-3 max-narrow:grid-cols-1">
          {names.map((name) => {
            const server = saved.get(name);
            return (
              <OptionCard
                key={name}
                type="checkbox"
                checked={selected.includes(name)}
                onChange={(checked) => onToggle(name, checked)}
              >
                <span className="option-body flex min-w-0 flex-1 flex-col gap-xs">
                  <strong className="option-title text-body-sm font-semibold leading-normal [overflow-wrap:anywhere]">
                    {name}
                  </strong>
                  <span className="help m-0 block text-body-sm font-normal leading-relaxed text-muted [overflow-wrap:anywhere]">
                    {error
                      ? "Can’t check this server."
                      : server
                        ? `${serverMeta(server)} · ${statusLabel(server.status)}`
                        : loading
                          ? "Checking…"
                          : "Not saved here. Add before launching."}
                  </span>
                </span>
              </OptionCard>
            );
          })}
        </div>
        {adding &&
          createPortal(
            <McpCatalogDialog
              servers={servers ?? []}
              onClose={() => setAdding(false)}
              onAdded={(name) => {
                setAdding(false);
                onToggle(name, true);
                onRefresh();
              }}
            />,
            document.body,
          )}
      </section>
      <ActionBar>
        <Button className="wizard-back" onClick={onBack}>
          Back
        </Button>
        <Button variant="primary" onClick={onContinue}>
          Review template <Icon name="arrow" size={16} />
        </Button>
      </ActionBar>
    </Panel>
  );
}
