import { useId } from "react";
import type { FormEvent } from "react";
import type { KitOption } from "../kit";
import { previewTemplate } from "../kit";
import type { SaveTemplateRequest } from "../../../domain/templates";
import type { McpServer } from "../../../domain/mcp";
import Icon from "../../../common/components/Icon";

export function ReviewStep({
  agent,
  mixins,
  selectedKits,
  name,
  onName,
  workspace,
  onWorkspace,
  mountless,
  onMountless,
  savePath,
  onSavePath,
  editing,
  busy,
  request,
  mcpServers,
  mcpServersLoading,
  mcpServersError,
  selectedMcpServers,
  onToggleMcpServer,
  onReloadMcpServers,
  onSubmit,
  onBrowse,
  onBack,
}: {
  agent: KitOption;
  mixins: KitOption[];
  selectedKits: KitOption[];
  name: string;
  onName: (value: string) => void;
  workspace: string;
  onWorkspace: (value: string) => void;
  mountless: boolean;
  onMountless: (value: boolean) => void;
  savePath: string;
  onSavePath: (value: string) => void;
  /** Editing overwrites the saved file in place; no save location is offered. */
  editing: boolean;
  busy: boolean;
  request: SaveTemplateRequest;
  /** Null until the host's registrations are read; a failed read keeps saved names usable. */
  mcpServers: McpServer[] | null;
  mcpServersLoading: boolean;
  mcpServersError: string | null;
  selectedMcpServers: string[];
  onToggleMcpServer: (name: string, selected: boolean) => void;
  onReloadMcpServers: () => void;
  onSubmit: (launch: boolean) => void;
  onBrowse: (target: "workspace" | "path") => void;
  onBack: () => void;
}) {
  const id = useId();
  const registeredServers = mcpServers ?? [];
  const mcpRows = [
    ...registeredServers.map((server) => ({ name: server.name, registered: true })),
    ...selectedMcpServers
      .filter((name) => !registeredServers.some((server) => server.name === name))
      .map((name) => ({ name, registered: false })),
  ];
  const unregisteredHelp =
    mcpServers === null
      ? mcpServersError
        ? "Registration could not be checked."
        : "Saved selection. Checking registration…"
      : "Not registered on this computer.";
  return (
    <form
      className="panel catalog-panel"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        onSubmit(submitter?.getAttribute("value") === "launch");
      }}
    >
      <h2>Bring your project</h2>
      <p className="help intro">
        Name this environment and choose the project folder it works in.{" "}
        {editing
          ? "Saving updates this template where it is saved today."
          : "Sandy saves it as a reusable template."}
      </p>
      <fieldset className="catalog-unframed" disabled={busy}>
        <legend className="sr-only">Project details</legend>
        <label className="field" htmlFor={`${id}-name`}>
          Name <span className="sr-only">(required)</span>
          <input
            id={`${id}-name`}
            value={name}
            required
            maxLength={128}
            pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]*"
            placeholder="Project name"
            onChange={(event) => onName(event.target.value)}
          />
          <span className="help">
            Used for the sandbox and its saved template. Start with a letter or number; use letters,
            numbers, dots, underscores, or hyphens.
          </span>
        </label>
        <label className="check" htmlFor={`${id}-mountless`}>
          <input
            id={`${id}-mountless`}
            type="checkbox"
            checked={mountless}
            onChange={(event) => onMountless(event.target.checked)}
          />
          Start without a project folder
        </label>
        <p className="help" id={`${id}-mountless-help`}>
          No folder from this computer is shared with the sandbox. Files stay inside it and are
          removed with it.
        </p>
        {!mountless && (
          <>
            <label className="field" htmlFor={`${id}-workspace`}>
              Project folder <span className="sr-only">(required)</span>
            </label>
            <div className="path-row">
              <input
                id={`${id}-workspace`}
                value={workspace}
                required
                placeholder="Folder path"
                aria-describedby={`${id}-workspace-help`}
                onChange={(event) => onWorkspace(event.target.value)}
              />
              <button type="button" className="btn" onClick={() => onBrowse("workspace")}>
                Browse…
              </button>
            </div>
            <p className="help" id={`${id}-workspace-help`}>
              Choose an existing folder on this computer. The template remembers it for reuse.
            </p>
          </>
        )}
        {!editing && (
          <details className="catalog-technical">
            <summary>Choose a custom save location</summary>
            <label className="field" htmlFor={`${id}-path`}>
              Save file location (optional)
            </label>
            <div className="path-row">
              <input
                id={`${id}-path`}
                value={savePath}
                placeholder="Sandy’s default location"
                aria-describedby={`${id}-path-help`}
                onChange={(event) => onSavePath(event.target.value)}
              />
              <button type="button" className="btn" onClick={() => onBrowse("path")}>
                Choose file…
              </button>
            </div>
            <p className="help" id={`${id}-path-help`}>
              Leave blank to let Sandy store it for you, outside your project folder.
            </p>
            {savePath && (
              <button type="button" className="textbtn" onClick={() => onSavePath("")}>
                Use Sandy’s storage
              </button>
            )}
          </details>
        )}
        <section className="catalog-mcp" aria-labelledby={`${id}-mcp`}>
          <div className="sectionhead">
            <div>
              <h3 id={`${id}-mcp`}>MCP servers</h3>
              <p className="help intro">
                Optional tools from servers registered on this computer. New sandboxes load
                them by name; a resumed sandbox keeps its current servers.
              </p>
            </div>
            <span className="badge pill">{selectedMcpServers.length} selected</span>
          </div>
          {mcpServersError && (
            <p className="help" role="status">
              Couldn’t read registered MCP servers. Saved selections can still be removed.{" "}
              <button type="button" className="textbtn" onClick={onReloadMcpServers}>
                Try again
              </button>
            </p>
          )}
          {!mcpServersError && mcpServersLoading && mcpServers === null && (
            <p className="help" role="status">
              <span className="spinner" /> Checking registered MCP servers…
            </p>
          )}
          {mcpServers !== null && mcpServers.length === 0 && (
            <p className="help">
              No MCP servers are registered on this computer. Add one from MCP servers to use it
              here.
            </p>
          )}
          {mcpRows.length > 0 && (
            <fieldset className="catalog-unframed">
              <legend className="sr-only">MCP servers to load</legend>
              <div className="options">
                {mcpRows.map(({ name, registered: available }) => {
                  const selected = selectedMcpServers.includes(name);
                  return (
                    <label className={`option ${selected ? "selected" : ""}`} key={name}>
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={(event) => onToggleMcpServer(name, event.target.checked)}
                      />
                      <span className="option-body">
                        <span className="option-title">
                          <strong>{name}</strong>
                        </span>
                        {!available && <span className="help">{unregisteredHelp}</span>}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
        </section>
        <div className="catalog-review">
          <h3>What you’ll get</h3>
          <dl className="details catalog-review-grid">
            <dt>Name</dt>
            <dd>{name.trim() || "Not set"}</dd>
            <dt>Agent or workload</dt>
            <dd>{agent.name}</dd>
            <dt>Add-ons</dt>
            <dd>
              {mixins.length
                ? mixins
                    .map((kit) => [kit.name, kit.reference].filter(Boolean).join(" "))
                    .join(", ")
                : "None"}
            </dd>
            <dt>MCP servers</dt>
            <dd>{selectedMcpServers.length ? selectedMcpServers.join(", ") : "None"}</dd>
            <dt>Project folder</dt>
            <dd>{mountless ? "None (isolated)" : workspace.trim() || "Not set"}</dd>
            {!editing && (
              <>
                <dt>Saves to</dt>
                <dd>{savePath.trim() || "Sandy’s template storage"}</dd>
              </>
            )}
          </dl>
          <details className="catalog-technical">
            <summary>Technical details</summary>
            <p className="help">Kit format v{agent.schemaVersion} · environment schema v1</p>
            <h4>Exact kit references</h4>
            <ul className="catalog-reference-list">
              {selectedKits.map((kit) => (
                <li key={kit.id}>
                  <strong>{kit.name}</strong>
                  <code>{kit.source}</code>
                </li>
              ))}
            </ul>
            <h4>File preview</h4>
            <pre className="catalog-yaml" aria-label="Environment YAML preview">
              <code>{previewTemplate(request)}</code>
            </pre>
            <p className="help">The real file and final path appear after saving.</p>
          </details>
        </div>
        <div className="actionbar">
          <button type="button" className="btn" onClick={onBack}>
            Back
          </button>
          <button
            type="submit"
            name="action"
            value="save"
            className="btn"
            disabled={!name.trim() || (!mountless && !workspace.trim())}
          >
            {editing ? "Update template" : "Save template"}
          </button>
          <button
            type="submit"
            name="action"
            value="launch"
            className="btn primary"
            disabled={!name.trim() || (!mountless && !workspace.trim())}
          >
            {busy
              ? editing
                ? "Updating template…"
                : "Saving template…"
              : editing
                ? "Update & launch"
                : "Save & launch"}{" "}
            <Icon name="arrow" size={16} />
          </button>
        </div>
      </fieldset>
    </form>
  );
}
