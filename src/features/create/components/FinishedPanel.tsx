import type { LaunchProgress, SavedTemplate } from "../../../domain/templates";
import Icon from "../../../common/components/Icon";
import { LaunchConsole } from "../../../common/components/LaunchConsole";
import { displayText } from "../../../common/lib/displayText";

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
            ? `${displayText(saved.name)} is ready in your sandboxes.`
            : edited
              ? `${displayText(saved.name)} was saved over its existing file. You can launch it now, or reuse it from Templates later.`
              : "You can launch this template now, or reuse it from Templates later."}
      </p>
      <dl className="details catalog-review-grid">
        <dt>Name</dt>
        <dd>{displayText(saved.name)}</dd>
        <dt>File</dt>
        <dd>
          <code>{displayText(saved.path)}</code>
        </dd>
        <dt>Agent</dt>
        <dd>{displayText(saved.agent)}</dd>
        <dt>Kit format</dt>
        <dd>v{saved.kitVersion}</dd>
        <dt>Workspace</dt>
        <dd>{saved.workspace ? displayText(saved.workspace) : "None (mountless, isolated)"}</dd>
      </dl>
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
      <div className="sectionhead">
        <h3>Saved YAML</h3>
        <button type="button" className="btn" disabled={busy} onClick={onCopy}>
          <Icon name="clipboard" size={16} /> Copy YAML
        </button>
      </div>
      <details className="catalog-yaml-details">
        <summary>Show saved YAML</summary>
        <pre className="catalog-yaml" aria-label="Saved template YAML">
          <code>{displayText(saved.content)}</code>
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
