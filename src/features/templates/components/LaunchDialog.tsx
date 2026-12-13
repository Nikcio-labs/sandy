import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { SavedTemplate } from "../../../domain/templates";
import { launchTemplate } from "../../../domain/templates";
import { listSandboxes } from "../../../domain/sandbox";
import { pickWorkspace } from "../../../domain/catalog";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { LaunchConsole } from "../../../common/components/LaunchConsole";
import { useLaunchProgress } from "../../../common/hooks/useLaunchProgress";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import { actionErrorMessage } from "../../../common/lib/actionTimeout";
import "./LaunchDialog.css";

export function LaunchDialog({
  template,
  onLaunched,
  onClose,
}: {
  template: SavedTemplate;
  onLaunched: (notice: string, sandbox: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useMountedRef();
  const actionLock = useRef(false);
  const [name, setName] = useState(() =>
    template.name
      .trim()
      .replace(/^[^a-zA-Z0-9]+/, "")
      .replace(/[^a-zA-Z0-9_.-]+/g, "-")
      .slice(0, 128),
  );
  const hasPrimaryWorkspace = Boolean(template.workspace);
  const hasAdditionalWorkspaces = template.additionalWorkspaces.length > 0;
  const additionalLabel = `${template.additionalWorkspaces.length} additional ${
    template.additionalWorkspaces.length === 1 ? "workspace" : "workspaces"
  }`;
  const [workspace, setWorkspace] = useState(template.workspace);
  // Only a template with no host mounts starts mountless; additional
  // workspaces stay attached unless the user opts into a mountless launch.
  const [mountless, setMountless] = useState(!hasPrimaryWorkspace && !hasAdditionalWorkspaces);
  const [busy, setBusy] = useState<"launch" | "workspace" | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const launchProgress = useLaunchProgress();
  // Distinguishes a failed launch (keep the console visible) from an error
  // raised before any CLI work, such as a workspace-picker failure.
  const [attempted, setAttempted] = useState(false);
  // A successful launch keeps the dialog open so the CLI output can be read;
  // the dashboard handoff happens only through View sandbox.
  const [launched, setLaunched] = useState(false);
  const [resumed, setResumed] = useState(false);
  // A sandbox with this name already exists: launching resumes it instead of
  // applying the template, so the workspace choices are locked.
  const [existing, setExisting] = useState<string | null>(null);

  useEffect(() => {
    if (!dialog.current?.open) {
      dialog.current?.showModal();
      dialog.current?.querySelector<HTMLInputElement>("input")?.focus();
    }
  }, []);

  useEffect(() => {
    const candidate = name.trim();
    if (!candidate) {
      setExisting(null);
      return;
    }
    let active = true;
    listSandboxes()
      .then((sandboxes) => {
        if (active)
          setExisting(sandboxes.some((sandbox) => sandbox.name === candidate) ? candidate : null);
      })
      .catch(() => {
        // Without the list the resume state is unknown; launch reports it.
      });
    return () => {
      active = false;
    };
  }, [name]);

  const resume = existing === name.trim();
  // A primary workspace is optional: mountless templates and templates with
  // only additional workspaces launch with a name alone.
  const ready =
    !!name.trim() && (resume || !hasPrimaryWorkspace || mountless || !!workspace.trim());
  useEffect(() => {
    if (launchError || launched) dialog.current?.scrollTo({ top: 0 });
  }, [launchError, launched]);
  const mcpServers = template.mcpServers ?? [];

  const close = () => {
    if (actionLock.current) return;
    dialog.current?.close();
  };

  const browse = async () => {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy("workspace");
    setLaunchError(null);
    try {
      const path = await pickWorkspace();
      if (path && mounted.current) setWorkspace(path);
    } catch (failure) {
      if (mounted.current) setLaunchError(String(failure));
    } finally {
      actionLock.current = false;
      if (mounted.current) setBusy(null);
    }
  };

  const launch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (actionLock.current) return;
    if (!ready) {
      setLaunchError(name.trim() ? "Enter a workspace folder." : "Enter a sandbox name.");
      return;
    }
    actionLock.current = true;
    setBusy("launch");
    setLaunchError(null);
    setLaunched(false);
    setResumed(resume);
    setAttempted(true);
    // An empty override is an explicit mountless launch. Omitting it keeps
    // the template's additional mounts when there is no primary workspace.
    const workspaceOverride = hasPrimaryWorkspace
      ? mountless
        ? ""
        : workspace.trim()
      : mountless
        ? ""
        : undefined;
    try {
      await launchProgress.run((onProgress) =>
        launchTemplate(
          {
            id: template.id,
            name: name.trim(),
            ...(workspaceOverride !== undefined ? { workspace: workspaceOverride } : {}),
          },
          onProgress,
        ),
      );
      if (!mounted.current) return;
      setLaunched(true);
    } catch (failure) {
      if (mounted.current) setLaunchError(actionErrorMessage(failure));
    } finally {
      actionLock.current = false;
      if (mounted.current) setBusy(null);
    }
  };

  const viewSandbox = () => {
    const sandbox = name.trim();
    onLaunched(
      resumed
        ? `${sandbox} resumed from ${template.name}.`
        : `${sandbox} launched from ${template.name}.`,
      sandbox,
    );
    dialog.current?.close();
  };

  const mountList = (
    <ul className="launch-mounts">
      {template.additionalWorkspaces.map((mount, index) => (
        <li key={`${mount.path}-${index}`}>
          <code>{mount.path}</code>
          {mount.target && (
            <span>
              {" → "}
              <code>{mount.target}</code>
            </span>
          )}
          {mount.readOnly && <span className="badge">Read-only</span>}
        </li>
      ))}
    </ul>
  );

  return (
    <dialog
      ref={dialog}
      className="appdialog"
      aria-labelledby={`${id}-launch-title`}
      aria-describedby={`${id}-launch-description`}
      onCancel={(event) => {
        if (actionLock.current) event.preventDefault();
      }}
      onClose={() => {
        setLaunchError(null);
        onClose();
      }}
    >
      <form onSubmit={(event) => void launch(event)} aria-busy={busy !== null}>
        <div className="sectionhead">
          <h2 id={`${id}-launch-title`}>Launch {template.name}</h2>
          <button
            type="button"
            className="iconbtn"
            aria-label="Close launch dialog"
            disabled={busy !== null}
            onClick={close}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <p
          className="help intro"
          id={`${id}-launch-description`}
          hidden={busy === "launch" || launched}
        >
          {hasPrimaryWorkspace
            ? "Choose a name and workspace for this launch only."
            : hasAdditionalWorkspaces
              ? "Choose a name. This template's additional workspaces stay attached."
              : "Choose a name. This template has no host workspaces."}
        </p>
        {mcpServers.length > 0 && !resume && !launched && busy !== "launch" && (
          <dl className="details launch-mcp">
            <dt>MCP servers</dt>
            <dd>
              {mcpServers.join(", ")}
              <span className="help">
                Added when a new sandbox starts. Resuming keeps its current servers.
              </span>
            </dd>
          </dl>
        )}
        {launchError && (
          <ErrorBanner title="Couldn’t launch this sandbox.">
            <p>{launchError}</p>
            <span>Edit the details or try launching again.</span>
          </ErrorBanner>
        )}
        {launched && (
          <div className="banner" role="status">
            <strong>{resumed ? `Resumed ${name.trim()}` : `Launched ${name.trim()}`}</strong>
            <p>
              {resumed
                ? "The existing sandbox is running again."
                : "The sandbox is ready in your sandboxes."}{" "}
              Review the CLI output below, then view it.
            </p>
          </div>
        )}
        {busy !== "launch" && !launched && (
          <fieldset className="catalog-unframed" disabled={busy !== null}>
            <legend className="sr-only">Sandbox launch details</legend>
            <label className="field" htmlFor={`${id}-launch-name`}>
              Sandbox name
              <input
                id={`${id}-launch-name`}
                autoFocus
                required
                maxLength={128}
                pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]*"
                value={name}
                placeholder="Sandbox name"
                onChange={(event) => setName(event.target.value)}
              />
              <span className="help">
                Start with a letter or number. Dots, underscores and hyphens are also allowed.
              </span>
            </label>
            {resume ? (
              <div className="banner" role="status">
                <strong>Resume {name.trim()}</strong>
                <p>
                  This sandbox keeps its agent, kits, workspace and MCP servers. Choose another name
                  to create a new sandbox.
                </p>
              </div>
            ) : hasPrimaryWorkspace ? (
              <>
                <label className="check" htmlFor={`${id}-launch-mountless`}>
                  <input
                    id={`${id}-launch-mountless`}
                    type="checkbox"
                    checked={mountless}
                    onChange={(event) => setMountless(event.target.checked)}
                  />
                  Run without a workspace (mountless)
                </label>
                {mountless ? (
                  <p className="help">
                    {hasAdditionalWorkspaces
                      ? `No folder from this computer will be shared, including the ${additionalLabel}.`
                      : "No folder from this computer will be shared."}
                  </p>
                ) : (
                  <>
                    <label className="field" htmlFor={`${id}-launch-workspace`}>
                      Workspace folder
                    </label>
                    <div className="path-row">
                      <input
                        id={`${id}-launch-workspace`}
                        required
                        value={workspace}
                        placeholder="Absolute project path"
                        onChange={(event) => setWorkspace(event.target.value)}
                      />
                      <button type="button" className="btn" onClick={() => void browse()}>
                        Browse…
                      </button>
                    </div>
                    {hasAdditionalWorkspaces && (
                      <div className="launch-extra-workspaces">
                        <p className="help">Also mounts {additionalLabel} from this computer:</p>
                        {mountList}
                      </div>
                    )}
                  </>
                )}
              </>
            ) : hasAdditionalWorkspaces ? (
              <>
                {!mountless && (
                  <>
                    <p className="help intro">
                      This template has no primary workspace. It mounts {additionalLabel} from this
                      computer:
                    </p>
                    {mountList}
                  </>
                )}
                <label className="check" htmlFor={`${id}-launch-mountless`}>
                  <input
                    id={`${id}-launch-mountless`}
                    type="checkbox"
                    checked={mountless}
                    onChange={(event) => setMountless(event.target.checked)}
                  />
                  Run with no host workspaces (mountless)
                </label>
                {mountless && <p className="help">No folder from this computer will be shared.</p>}
              </>
            ) : (
              <p className="help">
                This template has no host workspaces; the sandbox is mountless.
              </p>
            )}
          </fieldset>
        )}
        {attempted && (
          <LaunchConsole
            phase={busy === "launch" || launched ? launchProgress.phase : null}
            lines={launchProgress.output ? launchProgress.output.split("\n") : []}
            emptyText={
              launchError ? "The CLI reported no console output." : "Waiting for sbx output…"
            }
          />
        )}
        {launched ? (
          <div className="actionbar end">
            <button type="button" className="btn" onClick={close}>
              Close
            </button>
            <button type="button" className="btn primary" onClick={viewSandbox}>
              View sandbox
            </button>
          </div>
        ) : (
          <div className="actionbar end">
            <button type="button" className="btn" disabled={busy !== null} onClick={close}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={busy !== null || !ready}>
              {busy === "launch" ? (
                <>
                  <span className="spinner" /> Launching…
                </>
              ) : launchError ? (
                "Retry launch"
              ) : resume ? (
                "Resume sandbox"
              ) : (
                "Launch sandbox"
              )}
            </button>
          </div>
        )}
        {busy === "workspace" && (
          <p className="statusline" role="status">
            Choose a workspace in the folder picker…
          </p>
        )}
      </form>
    </dialog>
  );
}
