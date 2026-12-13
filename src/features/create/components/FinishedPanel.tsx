import type { LaunchOutcome, SavedTemplate } from "../../../domain/templates";
import { launchSummary } from "../../../domain/templates";
import Icon from "../../../common/components/Icon";
import { LaunchConsole } from "../../../common/components/LaunchConsole";
import "./FinishedPanel.css";

export function FinishedPanel({
  saved,
  launched,
  launchLines,
  launchOutcome,
  busy,
  error,
  copyNotice,
  onRetryLaunch,
  onCopy,
  onTemplates,
  onClose,
  onLaunched,
}: {
  saved: SavedTemplate;
  launched: boolean;
  launchLines: readonly string[];
  launchOutcome: LaunchOutcome | null;
  busy: boolean;
  error: string | null;
  copyNotice: string;
  onRetryLaunch: () => void;
  onCopy: () => void;
  onTemplates?: () => void;
  onClose: () => void;
  onLaunched?: (sandbox: string) => void;
}) {
  // The CLI's concluding summary is not part of its streamed output.
  const summary = launchOutcome ? launchSummary(launchOutcome) : "";
  const lines = [...launchLines, ...(summary ? [summary] : [])];
  const attempted = launched || busy || error !== null || lines.length > 0;

  return (
    <div
      className={`panel catalog-panel catalog-finished ${attempted ? "catalog-finished-launch" : ""}`.trim()}
    >
      {attempted ? (
        <LaunchConsole
          phase={null}
          lines={lines}
          emptyText={busy ? "Waiting for sbx output…" : "The CLI reported no console output."}
        />
      ) : (
        <>
          {copyNotice && (
            <p className="help" role="status">
              {copyNotice}
            </p>
          )}
          <p className="help">
            {saved.name} · {saved.agent} ·{" "}
            {saved.workspace
              ? `${saved.workspace}${saved.workspaceClone ? " (clone mode)" : ""}${
                  saved.additionalWorkspaces.length
                    ? ` (+${saved.additionalWorkspaces.length} additional)`
                    : ""
                }`
              : saved.additionalWorkspaces.length
                ? `${saved.additionalWorkspaces.length} additional ${
                    saved.additionalWorkspaces.length === 1 ? "workspace" : "workspaces"
                  }`
                : "No host workspace"}
          </p>
          {!!saved.mcpServers?.length && (
            <p className="help">MCP servers: {saved.mcpServers.join(", ")}</p>
          )}
          <p className="help">
            <code>{saved.path}</code>
          </p>
          <details className="catalog-yaml-details">
            <summary>Show saved YAML</summary>
            <div className="sectionhead">
              <h2>Kit format v{saved.kitVersion}</h2>
              <button type="button" className="btn" disabled={busy} onClick={onCopy}>
                <Icon name="clipboard" size={16} /> Copy YAML
              </button>
            </div>
            <pre className="catalog-yaml" aria-label="Saved template YAML">
              <code>{saved.content}</code>
            </pre>
          </details>
        </>
      )}
      <div className="actionbar">
        {!launched && (
          <button type="button" className="btn primary" disabled={busy} onClick={onRetryLaunch}>
            {busy ? (
              <>
                <span className="spinner" /> Launching…
              </>
            ) : error ? (
              "Retry launch"
            ) : (
              "Launch sandbox"
            )}
          </button>
        )}
        {onTemplates && (
          <button
            type="button"
            className={launched && !onLaunched ? "btn primary" : "btn"}
            disabled={busy}
            onClick={onTemplates}
          >
            View saved templates
          </button>
        )}
        {launched && onLaunched && (
          <button
            type="button"
            className="btn primary"
            disabled={busy}
            onClick={() => onLaunched(saved.name)}
          >
            View sandbox
          </button>
        )}
        <button type="button" className="btn" disabled={busy} onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}
