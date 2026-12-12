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
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const [name, setName] = useState(template.name);
  const [workspace, setWorkspace] = useState(template.workspace);
  const [mountless, setMountless] = useState(!template.workspace);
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
  const [existing, setExisting] = useState(false);

  useEffect(() => {
    if (!dialog.current?.open) {
      dialog.current?.showModal();
      dialog.current?.querySelector<HTMLInputElement>("input")?.focus();
    }
  }, []);

  useEffect(() => {
    const candidate = name.trim();
    if (!candidate) {
      setExisting(false);
      return;
    }
    let active = true;
    listSandboxes()
      .then((sandboxes) => {
        if (active) setExisting(sandboxes.some((sandbox) => sandbox.name === candidate));
      })
      .catch(() => {
        // Without the list the resume state is unknown; launch reports it.
      });
    return () => {
      active = false;
    };
  }, [name]);

  const resume = existing;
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
    if (!name.trim() || (!mountless && !workspace.trim())) {
      setLaunchError("Enter a sandbox name and a workspace folder.");
      return;
    }
    actionLock.current = true;
    setBusy("launch");
    setLaunchError(null);
    setLaunched(false);
    setResumed(resume);
    setAttempted(true);
    try {
      await launchProgress.run((onProgress) =>
        launchTemplate(
          {
            id: template.id,
            name: name.trim(),
            workspace: mountless ? "" : workspace.trim(),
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
        returnFocus.current?.focus();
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
        <p className="help intro" id={`${id}-launch-description`}>
          Choose a new name or workspace to reuse this environment. These choices apply to this
          launch.
        </p>
        {mcpServers.length > 0 && (
          <dl className="details launch-mcp">
            <dt>MCP servers</dt>
            <dd>
              {mcpServers.join(", ")}
              <span className="help">
                Loaded from this computer by name when a new sandbox starts. Resuming keeps the
                sandbox’s existing servers.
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
        {resume && !launched && (
          <div className="banner" role="status">
            <strong>Resume {name.trim()}</strong>
            <p>
              This name already exists. Its agent, kits, workspace, and MCP servers are kept; the
              template is not applied again.
            </p>
          </div>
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
        <fieldset className="catalog-unframed" disabled={busy !== null || launched}>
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
              Use a new name to create a separate sandbox. Start with a letter or number; use
              letters, numbers, dots, underscores, or hyphens.
            </span>
          </label>
          <label className="check" htmlFor={`${id}-launch-mountless`}>
            <input
              id={`${id}-launch-mountless`}
              type="checkbox"
              checked={mountless}
              disabled={resume}
              onChange={(event) => setMountless(event.target.checked)}
            />
            Run without a workspace (mountless)
          </label>
          <p className="help" id={`${id}-launch-mountless-help`}>
            The sandbox gets no folder from this computer, isolating it from the host file system.
          </p>
          {!mountless && (
            <>
              <label className="field" htmlFor={`${id}-launch-workspace`}>
                Workspace folder
              </label>
              <div className="path-row">
                <input
                  id={`${id}-launch-workspace`}
                  required
                  value={workspace}
                  disabled={resume}
                  placeholder="Absolute project path"
                  onChange={(event) => setWorkspace(event.target.value)}
                />
                <button
                  type="button"
                  className="btn"
                  onClick={() => void browse()}
                  disabled={resume}
                >
                  Browse…
                </button>
              </div>
            </>
          )}
        </fieldset>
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
            <button
              type="submit"
              className="btn primary"
              disabled={busy !== null || !name.trim() || (!mountless && !workspace.trim())}
            >
              {busy === "launch" ? (
                <>
                  <span className="spinner" /> Launching…
                </>
              ) : launchError ? (
                "Retry launch"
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
        {attempted && (
          <LaunchConsole
            phase={busy === "launch" || launched ? launchProgress.phase : null}
            lines={launchProgress.output ? launchProgress.output.split("\n") : []}
            emptyText={
              launchError ? "The CLI reported no console output." : "Waiting for sbx output…"
            }
          />
        )}
      </form>
    </dialog>
  );
}
