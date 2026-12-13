import type { LaunchProgress, SavedTemplate } from "../../../domain/templates";
import Icon from "../../../common/components/Icon";
import { LaunchConsole } from "../../../common/components/LaunchConsole";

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
  return (
    <div className="panel catalog-panel catalog-finished">
      <span className={`empty-icon ${launched ? "green" : ""}`}>
        <Icon name={launched ? "check" : "template"} size={30} />
      </span>
      <h2>{launched ? "Sandbox launched" : edited ? "Template updated" : "Template saved"}</h2>
      <p className="help intro">
        {busy
          ? "Launching your sandbox…"
          : launched
            ? `${saved.name} is ready in your sandboxes.`
            : edited
              ? `${saved.name} was saved over its existing file. You can launch it now, or reuse it from Templates later.`
              : "You can launch this template now, or reuse it from Templates later."}
      </p>
      {attempted && (
        <LaunchConsole
          phase={busy || launched ? launchPhase : null}
          lines={launchLines}
          emptyText={busy ? "Waiting for sbx output…" : "The CLI reported no console output."}
        />
      )}
      {copyNotice && (
        <p className="help" role="status">
          {copyNotice}
        </p>
      )}
      <p className="help">
        {saved.name} · {saved.agent} · {saved.workspace || "No host workspace"}
      </p>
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
