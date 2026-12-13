import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { LaunchOutcome, SavedTemplate } from "../../../domain/templates";
import { launchSummary, launchTemplate } from "../../../domain/templates";
import { listSandboxes } from "../../../domain/sandbox";
import { pickWorkspace } from "../../../domain/catalog";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { CheckboxField } from "../../../common/components/CheckboxField";
import { LaunchConsole, launchPhaseLabel } from "../../../common/components/LaunchConsole";
import { PaneHeader } from "../../../common/components/Pane";
import { PathField } from "../../../common/components/PathField";
import { TextField } from "../../../common/components/TextField";
import { useBusyReporting } from "../../../common/hooks/useBusyReporting";
import { useLaunchProgress } from "../../../common/hooks/useLaunchProgress";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";
import { absolutePathCheck, requiredValue, validateWith } from "../../../common/lib/validation";
import "./LaunchPage.css";

/** A slow or unavailable list read must never pass for a free name. */
const NAME_CHECK_FAILED = "Couldn’t check whether this sandbox name already exists.";

function sandboxNameError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "Enter a sandbox name.";
  if (!/^[a-zA-Z0-9]/.test(trimmed)) return "Start with a letter or number.";
  if (!/^[a-zA-Z0-9_.-]+$/.test(trimmed)) {
    return "Use only letters, numbers, dots, underscores, or hyphens.";
  }
  if (trimmed.length > 128) return "Use 128 characters or fewer.";
  return null;
}

export function LaunchPage({
  template,
  onLaunched,
  onClose,
  onBusyChange,
}: {
  template: SavedTemplate;
  /** Called with the sandbox name when the user hands the launch to the dashboard. */
  onLaunched: (sandbox: string) => void;
  onClose: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const id = useId();
  const isLocalFile = template.source === "local_file";
  const mounted = useMountedRef();
  const actionLock = useRef(false);
  const stage = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(() =>
    template.name
      .trim()
      .replace(/^[^a-zA-Z0-9]+/, "")
      .replace(/[^a-zA-Z0-9_.-]+/g, "-")
      .slice(0, 128),
  );
  const hasPrimaryWorkspace = Boolean(template.workspace);
  const kitMounts = template.kitMounts ?? [];
  const hasOtherMounts = template.additionalWorkspaces.length + kitMounts.length > 0;
  const hasAdditionalWorkspaces = template.additionalWorkspaces.length > 0;
  const additionalLabel = `${template.additionalWorkspaces.length} additional ${
    template.additionalWorkspaces.length === 1 ? "workspace" : "workspaces"
  }`;
  const [workspace, setWorkspace] = useState(template.workspace);
  // Only a template with no host mounts starts mountless; additional
  // workspaces stay attached unless the user opts into a mountless launch.
  const [mountless, setMountless] = useState(!hasPrimaryWorkspace && !hasOtherMounts);
  const useSavedPath = workspace.trim() === template.workspace &&
    (isLocalFile || absolutePathCheck(template.workspace, "workspace") !== null);
  const [busy, setBusy] = useState<"launch" | "workspace" | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const launchProgress = useLaunchProgress();
  // Distinguishes a failed launch (keep the console visible) from an error
  // raised before any CLI work, such as a workspace-picker failure.
  const [attempted, setAttempted] = useState(false);
  // A successful launch keeps the pane open so the CLI output can be read;
  // the dashboard handoff happens only through View sandbox.
  const [launched, setLaunched] = useState(false);
  // The CLI's verdict, not the pre-check: a sandbox can appear between the
  // check and the launch, and only the launch knows whether it resumed one.
  const [launchOutcome, setLaunchOutcome] = useState<LaunchOutcome | null>(null);
  // A sandbox with this name already exists: launching resumes it instead of
  // applying the template, so the workspace choices are locked.
  const [nameCheck, setNameCheck] = useState<{
    name: string;
    state: "checking" | "exists" | "missing" | "failed";
  } | null>(null);
  const [checkAttempt, setCheckAttempt] = useState(0);
  const [scrolled, setScrolled] = useState(false);

  useBusyReporting(busy !== null, onBusyChange);

  const candidate = name.trim();
  // Derive from the checked name so a verdict is never shown for a name the
  // user has already edited away from.
  const existence =
    candidate === ""
      ? "idle"
      : nameCheck?.name === candidate
        ? nameCheck.state
        : "checking";
  const resume = existence === "exists";
  const checking = existence === "checking";
  const checkFailed = existence === "failed";

  useEffect(() => {
    const requested = name.trim();
    if (!requested) {
      setNameCheck(null);
      return;
    }
    let active = true;
    setNameCheck({ name: requested, state: "checking" });
    // The CLI cannot cancel a read, so the deadline only frees the pane: a late
    // list still resolves the shared call but is ignored here.
    withActionTimeout(ACTION_TIMEOUT_MS, "The sandbox list did not answer in time.", () =>
      listSandboxes(),
    )
      .then((sandboxes) => {
        if (!active) return;
        setNameCheck({
          name: requested,
          state: sandboxes.some((sandbox) => sandbox.name === requested) ? "exists" : "missing",
        });
      })
      .catch(() => {
        if (active) setNameCheck({ name: requested, state: "failed" });
      });
    return () => {
      active = false;
    };
  }, [name, checkAttempt]);

  const nameValid = sandboxNameError(name) === null;
  const workspaceValid =
    resume ||
    !hasPrimaryWorkspace ||
    mountless ||
    useSavedPath ||
    (isLocalFile ? Boolean(workspace.trim()) : absolutePathCheck(workspace, "workspace") === null);
  // A primary workspace is optional: mountless templates and templates with
  // only additional workspaces launch with a name alone.
  const ready = nameValid && workspaceValid;
  const mcpServers = template.mcpServers ?? [];
  const sandboxName = name.trim();
  const failed = attempted && busy === null && !launched && launchError !== null;
  // While the CLI runs and after it succeeds the form is gone, so the console
  // takes the remaining pane height exactly like the wizard's launch screen.
  const fillConsole = busy === "launch" || launched;

  useEffect(() => {
    if (launchError || launched) stage.current?.scrollTo({ top: 0 });
  }, [launchError, launched]);

  const close = () => {
    if (actionLock.current || busy !== null) return;
    onClose();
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
      const nameProblem = sandboxNameError(name);
      setLaunchError(
        nameProblem ??
          (isLocalFile
            ? "Enter a workspace folder."
            : "Enter an absolute workspace folder."),
      );
      return;
    }
    // The submit button is disabled in these states; this also guards a
    // programmatic submit and keeps an unknown verdict from launching blind.
    if (existence !== "exists" && existence !== "missing") return;
    actionLock.current = true;
    setBusy("launch");
    setLaunchError(null);
    setLaunched(false);
    setLaunchOutcome(null);
    setAttempted(true);
    // An empty override is an explicit mountless launch. Omitting it keeps
    // the template's additional mounts when there is no primary workspace, and
    // for linked local environment files lets sbx resolve unchanged relative
    // paths directly against the environment file without an overlay.
    const trimmedWorkspace = workspace.trim();
    const workspaceOverride = mountless
      ? ""
      : hasPrimaryWorkspace && !useSavedPath ? trimmedWorkspace : undefined;
    try {
      const outcome = await launchProgress.run((onProgress) =>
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
      setLaunchOutcome(outcome);
      setLaunched(true);
    } catch (failure) {
      if (mounted.current) setLaunchError(actionErrorMessage(failure));
    } finally {
      actionLock.current = false;
      if (mounted.current) setBusy(null);
    }
  };

  const intro = hasPrimaryWorkspace
    ? "Choose a name and workspace for this launch only."
    : hasOtherMounts
      ? "Choose a name. This template’s host folders stay attached."
      : "Choose a name. This template has no host workspaces, so the sandbox is mountless.";

  let headerTitle = template.name;
  let headerSubtitle: ReactNode = intro;
  let headerSubtitleRole: "status" | undefined;
  let headerLeading: ReactNode;
  if (busy === "launch") {
    headerTitle = "Launching sandbox";
    headerSubtitle = launchPhaseLabel(launchProgress.phase) ?? "Launching your sandbox…";
    headerSubtitleRole = "status";
    headerLeading = (
      <span className="empty-icon launch-status-icon" aria-hidden="true">
        <span className="spinner launch-status-spinner" />
      </span>
    );
  } else if (launched) {
    const didResume = launchOutcome?.resumed ?? false;
    headerTitle = didResume ? "Sandbox resumed" : "Sandbox launched";
    // A resumed launch kept the existing sandbox's configuration and never
    // applied the template, so the result must say what was actually kept.
    headerSubtitle = didResume
      ? `${sandboxName} is running again with its existing agent, kits, and workspace.`
      : `${sandboxName} is ready in your sandboxes.`;
    headerSubtitleRole = "status";
    headerLeading = (
      <span className="empty-icon launch-status-icon green" aria-hidden="true">
        <Icon name="check" size={22} />
      </span>
    );
  } else if (failed) {
    headerTitle = "Launch failed";
    headerSubtitle = "Review the console output, then edit the details or retry.";
    headerSubtitleRole = "status";
    headerLeading = (
      <span className="empty-icon launch-status-icon red" aria-hidden="true">
        <Icon name="close" size={22} />
      </span>
    );
  }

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

  // The CLI's concluding summary is not part of its streamed output.
  const summary = launchOutcome ? launchSummary(launchOutcome) : "";
  const consoleLines = [...launchProgress.lines, ...(summary ? [summary] : [])];

  return (
    <section
      className="pane launch-page"
      aria-labelledby={`${id}-title`}
      aria-busy={busy !== null}
    >
      <PaneHeader
        label={headerTitle}
        backLabel="Templates"
        context="Launch template"
        leading={headerLeading}
        subtitle={headerSubtitle}
        subtitleRole={headerSubtitleRole}
        headingId={`${id}-title`}
        headingLevel={1}
        backDisabled={busy !== null}
        onBack={close}
        scrolled={scrolled && !fillConsole}
        className="launch-pane-head"
      />

      <div
        ref={stage}
        className={`launch-stage ${fillConsole ? "launch-stage-fill" : ""}`.trim()}
        tabIndex={-1}
        onScroll={(event) => {
          const next = event.currentTarget.scrollTop > 0;
          setScrolled((previous) => (previous === next ? previous : next));
        }}
      >
        <form
          className="launch-panel"
          onSubmit={(event) => void launch(event)}
          aria-busy={busy !== null}
        >
          {launchError && (
            <ErrorBanner title="Couldn’t launch this sandbox.">
              <p>{launchError}</p>
              <span>Edit the details or try launching again.</span>
            </ErrorBanner>
          )}
          {!fillConsole && !launched && (
            <fieldset className="catalog-unframed launch-form" disabled={busy !== null}>
              <legend className="sr-only">Sandbox launch details</legend>
              <TextField
                id={`${id}-launch-name`}
                label="Sandbox name"
                required
                maxLength={128}
                pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]*"
                value={name}
                placeholder="Sandbox name"
                validate={validateWith(sandboxNameError)}
                onChange={(event) => {
                  setName(event.target.value);
                  // A verdict belongs to the name it was checked for; the
                  // effect records the checking state for the new name.
                  setNameCheck(null);
                }}
                help="Start with a letter or number. Dots, underscores and hyphens are also allowed."
              />
              {checking && (
                <p className="statusline" role="status">
                  <span className="spinner" /> Checking whether {sandboxName} already exists…
                </p>
              )}
              {checkFailed && (
                <ErrorBanner
                  title={NAME_CHECK_FAILED}
                  actionLabel="Check again"
                  onAction={() => setCheckAttempt((attempt) => attempt + 1)}
                >
                  <p>
                    The sandbox list is unavailable, so launching is paused to avoid resuming an
                    existing sandbox without saying so.
                  </p>
                </ErrorBanner>
              )}
              {mcpServers.length > 0 && !resume && (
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
              {resume ? (
                <div className="banner" role="status">
                  <strong>Resume {sandboxName}</strong>
                  <p>
                    This sandbox keeps its agent, kits, workspace and MCP servers. Choose another
                    name to create a new sandbox.
                  </p>
                </div>
              ) : hasPrimaryWorkspace ? (
                <>
                  <CheckboxField
                    id={`${id}-launch-mountless`}
                    checked={mountless}
                    onChange={(event) => setMountless(event.target.checked)}
                    label="Run without a workspace (mountless)"
                  />
                  {mountless ? (
                    <p className="help">
                      {hasAdditionalWorkspaces
                        ? `No folder from this computer will be shared, including the ${additionalLabel}.`
                        : "No folder from this computer will be shared."}
                    </p>
                  ) : (
                    <>
                      <PathField
                        id={`${id}-launch-workspace`}
                        label="Workspace folder"
                        required
                        value={workspace}
                        placeholder={
                          isLocalFile
                            ? "Project path (absolute or relative to the file)"
                            : "Absolute project path"
                        }
                        validate={
                          isLocalFile || useSavedPath
                            ? requiredValue
                            : validateWith((value) => absolutePathCheck(value, "workspace"))
                        }
                        onChange={(event) => setWorkspace(event.target.value)}
                        onBrowse={() => void browse()}
                        browseDisabled={busy === "workspace"}
                      />
                      {hasAdditionalWorkspaces && (
                        <div className="launch-extra-workspaces">
                          <p className="help">Also mounts {additionalLabel} from this computer:</p>
                          {mountList}
                        </div>
                      )}
                    </>
                  )}
                </>
              ) : hasOtherMounts ? (
                <>
                  {!mountless && hasAdditionalWorkspaces && (
                    <>
                      <p className="help intro">
                        This template has no primary workspace. It mounts {additionalLabel} from
                        this computer:
                      </p>
                      {mountList}
                    </>
                  )}
                  <CheckboxField
                    id={`${id}-launch-mountless`}
                    checked={mountless}
                    onChange={(event) => setMountless(event.target.checked)}
                    label="Run with no host workspaces (mountless)"
                  />
                  {mountless && (
                    <p className="help">No folder from this computer will be shared.</p>
                  )}
                </>
              ) : null}
              {!resume && !mountless && kitMounts.length > 0 && (
                <div className="launch-extra-workspaces">
                  <p className="help">Kit mounts from this computer:</p>
                  <ul className="launch-mounts">
                    {kitMounts.map((host, index) => <li key={index}><code>{host}</code></li>)}
                  </ul>
                </div>
              )}
            </fieldset>
          )}
          {attempted && (
            <LaunchConsole
              phase={null}
              lines={consoleLines}
              emptyText={
                launchError ? "The CLI reported no console output." : "Waiting for sbx output…"
              }
            />
          )}
          {busy === "workspace" && (
            <p className="statusline" role="status">
              <span className="spinner" /> Choose a workspace in the folder picker…
            </p>
          )}
          {launched ? (
            <div className="actionbar launch-actions">
              <button type="button" className="btn" onClick={close}>
                Close
              </button>
              <button type="button" className="btn primary" onClick={() => onLaunched(sandboxName)}>
                View sandbox
              </button>
            </div>
          ) : (
            <div className="actionbar launch-actions">
              <button type="button" className="btn" disabled={busy !== null} onClick={close}>
                Cancel
              </button>
              <button
                type="submit"
                className="btn primary"
                disabled={busy !== null || checking || checkFailed || !ready}
              >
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
        </form>
      </div>
    </section>
  );
}
