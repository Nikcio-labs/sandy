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
import "./McpStep.css";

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
      <section className="catalog-mcp" aria-labelledby={id} aria-busy={loading}>
        <div className="review-section-head">
          <h2 id={id}>MCP servers</h2>
          <Badge >{selected.length} selected</Badge>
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
        <p className="help">
          Choose tools to load in new sandboxes. Resuming a sandbox keeps its current servers.
        </p>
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
          <p className="help" role="status">
            Loading servers…
          </p>
        )}
        {!loading && !error && !names.length && (
          <p className="help">No servers on this computer yet.</p>
        )}
        <div className="options">
          {names.map((name) => {
            const server = saved.get(name);
            return (
              <OptionCard
                key={name}
                type="checkbox"
                checked={selected.includes(name)}
                onChange={(checked) => onToggle(name, checked)}
              >
                <span className="option-body">
                  <strong className="option-title">{name}</strong>
                  <span className="help">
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
      <div className="actionbar">
        <Button className="wizard-back" onClick={onBack}>
          Back
        </Button>
        <Button variant="primary" onClick={onContinue}>
          Review template <Icon name="arrow" size={16} />
        </Button>
      </div>
    </Panel>
  );
}
