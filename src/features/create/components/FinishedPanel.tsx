import type { LaunchProgress, SavedTemplate } from "../../../domain/templates";
import Icon from "../../../common/components/Icon";
import { LaunchConsole, launchPhaseLabel } from "../../../common/components/LaunchConsole";
import "./FinishedPanel.css";

export function FinishedPanel({
  saved,
  launched,
  launchPhase,
  launchOutput,
  busy,
  error,
  copyNotice,
  edited,
  onRetryLaunch,
  onCopy,
  onTemplates,
  onClose,
  onLaunched,
}: {
  saved: SavedTemplate;
  launched: boolean;
  launchPhase: LaunchProgress | null;
  launchOutput: string;
  busy: boolean;
  error: string | null;
  copyNotice: string;
  /** Editing saved over the existing file instead of creating a new one. */
  edited?: boolean;
  onRetryLaunch: () => void;
  onCopy: () => void;
  onTemplates?: () => void;
  onClose: () => void;
  onLaunched?: (sandbox: string) => void;
}) {
  const launchLines = launchOutput ? launchOutput.split("\n") : [];
  const attempted = launched || busy || error !== null || launchLines.length > 0;
  const failed = attempted && !busy && !launched && error !== null;
  const iconTone = launched ? "green" : failed ? "red" : "";
  const heading = busy
    ? "Launching sandbox"
    : launched
      ? "Sandbox launched"
      : failed
        ? "Launch failed"
        : edited
          ? "Template updated"
          : "Template saved";
  const message = busy
    ? (launchPhaseLabel(launchPhase) ?? "Launching your sandbox…")
    : launched
      ? `${saved.name} is ready in your sandboxes.`
      : failed
        ? `${saved.name} is saved. Review the console output and retry when ready.`
        : edited
          ? `${saved.name} was saved over its existing file. You can launch it now, or reuse it from Templates later.`
          : "You can launch this template now, or reuse it from Templates later.";

  return (
    <div
      className={`panel catalog-panel catalog-finished ${attempted ? "catalog-finished-launch" : ""}`.trim()}
    >
      <div className="finished-header">
        <span className={`empty-icon ${iconTone}`.trim()} aria-hidden="true">
          {busy ? (
            <span className="spinner finished-spinner" />
          ) : (
            <Icon name={launched ? "check" : failed ? "close" : "template"} size={26} />
          )}
        </span>
        <div className="finished-copy">
          <h2>{heading}</h2>
          <p className="help intro" role={attempted ? "status" : undefined}>
            {message}
          </p>
        </div>
      </div>
      {attempted ? (
        <LaunchConsole
          phase={null}
          lines={launchLines}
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
          {!!saved.mcpServers?.length && <p className="help">MCP servers: {saved.mcpServers.join(", ")}</p>}
          <p className="help">
            <code>{saved.path}</code>
          </p>
          <details className="catalog-yaml-details">
            <summary>Show saved YAML</summary>
            <div className="sectionhead">
              <h3>Kit format v{saved.kitVersion}</h3>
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
