import { useMemo } from "react";
import { Button } from "../../../common/components/Button";
import { Spinner } from "../../../common/components/Progress";
import type { SavedTemplate } from "../../../domain/templates";
import Icon from "../../../common/components/Icon";
import { LaunchConsole } from "../../../common/components/LaunchConsole";
import "./FinishedPanel.css";

export function FinishedPanel({
  saved,
  launched,
  launchLines,
  launchSummary,
  busy,
  error,
  copyNotice,
  onBeginLaunch,
  onRetryLaunch,
  onConfigureSecrets,
  onCopy,
  onTemplates,
  onClose,
  onLaunched,
}: {
  saved: SavedTemplate;
  launched: boolean;
  launchLines: readonly string[];
  launchSummary?: string | null;
  busy: boolean;
  error: string | null;
  copyNotice: string;
  onBeginLaunch: () => void;
  onRetryLaunch: () => void;
  onConfigureSecrets?: () => void;
  onCopy: () => void;
  onTemplates?: () => void;
  onClose: () => void;
  onLaunched?: (sandbox: string) => void;
}) {
  // The backend's summary is authoritative about creating versus resuming, so it trails the streamed CLI output as the final line.
  const lines = useMemo(
    () => (launchSummary ? [...launchLines, launchSummary] : launchLines),
    [launchLines, launchSummary],
  );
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
              <Button disabled={busy} onClick={onCopy}>
                <Icon name="clipboard" size={16} /> Copy YAML
              </Button>
            </div>
            <pre className="catalog-yaml" aria-label="Saved template YAML" tabIndex={0}>
              <code>{saved.content}</code>
            </pre>
          </details>
        </>
      )}
      <div className="actionbar">
        {!launched && error && onConfigureSecrets && (
          <Button disabled={busy} onClick={onConfigureSecrets}>
            <Icon name="key" size={15} /> Configure secrets
          </Button>
        )}
        {!launched && (
          <Button
            variant="primary"
            disabled={busy}
            onClick={attempted ? onRetryLaunch : onBeginLaunch}
          >
            {busy ? (
              <>
                <Spinner /> Launching…
              </>
            ) : error ? (
              "Retry launch"
            ) : (
              "Launch sandbox"
            )}
          </Button>
        )}
        {onTemplates && (
          <Button
            variant={launched && !onLaunched ? "primary" : "standard"}
            disabled={busy}
            onClick={onTemplates}
          >
            View saved templates
          </Button>
        )}
        {launched && onLaunched && (
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => onLaunched(saved.name)}
          >
            View sandbox
          </Button>
        )}
        <Button disabled={busy} onClick={onClose}>
          Done
        </Button>
      </div>
    </div>
  );
}
