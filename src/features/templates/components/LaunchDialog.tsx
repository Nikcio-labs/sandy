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
  const [name, setName] = useState(() =>
    template.name
      .trim()
      .replace(/^[^a-zA-Z0-9]+/, "")
      .replace(/[^a-zA-Z0-9_.-]+/g, "-")
      .slice(0, 128),
  );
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
  const ready = !!name.trim() && (resume || mountless || !!workspace.trim());
  useEffect(() => {
    if (launchError || launched) dialog.current?.scrollTo({ top: 0 });
  }, [launchError, launched]);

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
          Choose a name and workspace for this launch only.
        </p>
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
                  This sandbox keeps its agent, kits and workspace. Choose another name to create a
                  new sandbox.
                </p>
              </div>
            ) : (
              <>
                <label className="check" htmlFor={`${id}-launch-mountless`}>
                  <input
                    id={`${id}-launch-mountless`}
                    type="checkbox"
                    checked={mountless}
                    disabled={!template.workspace}
                    onChange={(event) => setMountless(event.target.checked)}
                  />
                  Run without a workspace (mountless)
                </label>
                {mountless && (
                  <p className="help">
                    {template.workspace
                      ? "No folder from this computer will be shared."
                      : "Edit this template to add a workspace."}
                  </p>
                )}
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
                        placeholder="Absolute project path"
                        onChange={(event) => setWorkspace(event.target.value)}
                      />
                      <button type="button" className="btn" onClick={() => void browse()}>
                        Browse…
                      </button>
                    </div>
                  </>
                )}
              </>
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
