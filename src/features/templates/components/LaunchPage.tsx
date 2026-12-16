import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { SavedTemplate } from "../../../domain/templates";
import { launchTemplate } from "../../../domain/templates";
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
import {
  LaunchSecretsStep,
  launchSecretDraftError,
  saveLaunchSecrets,
  type LaunchSecretDraft,
  type LaunchSecretDrafts,
} from "./LaunchSecretsStep";
import "./LaunchPage.css";

type SandboxListState =
  | { status: "checking" }
  | { status: "ready"; names: ReadonlySet<string> }
  | { status: "failed"; error: string };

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
  const hasPrimaryWorkspace = Boolean(template.workspace.trim());
  const kitMounts = template.kitMounts ?? [];
  const hasOtherMounts = template.additionalWorkspaces.length + kitMounts.length > 0;
  const hasAdditionalWorkspaces = template.additionalWorkspaces.length > 0;
  // sbx refuses additional workspaces without a primary workspace, so a saved template in that shape can only launch after explicitly dropping them.
  const extraOnly = !hasPrimaryWorkspace && hasAdditionalWorkspaces;
  const additionalLabel = `${template.additionalWorkspaces.length} additional ${
    template.additionalWorkspaces.length === 1 ? "workspace" : "workspaces"
  }`;
  const [workspace, setWorkspace] = useState(template.workspace);
  // Only a template with no host mounts starts mountless; additional workspaces stay attached unless the user opts into a mountless launch.
  const [mountless, setMountless] = useState(!hasPrimaryWorkspace && !hasOtherMounts);
  const useSavedPath = workspace.trim() === template.workspace &&
    (isLocalFile || absolutePathCheck(template.workspace, "workspace") !== null);
  const [busy, setBusy] = useState<"launch" | "secrets" | "workspace" | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [step, setStep] = useState<"details" | "secrets">("details");
  const [secretDrafts, setSecretDrafts] = useState<LaunchSecretDrafts>({});
  const [secretsRefresh, setSecretsRefresh] = useState(0);
  const launchProgress = useLaunchProgress();
  // Distinguishes a failed launch (keep the console visible) from an error raised before any CLI work, such as a workspace-picker failure.
  const [attempted, setAttempted] = useState(false);
  // A successful launch keeps the pane open so the CLI output can be read; the dashboard handoff happens only through View sandbox.
  const [launched, setLaunched] = useState(false);
  const [resumed, setResumed] = useState(false);
  const [launchSummary, setLaunchSummary] = useState<string | null>(null);
  // Load the sandbox list once on mount (and on retry / after a failed launch) so typing derives resume state synchronously with zero per-keystroke CLI spawns or layout shifts.
  const [listState, setListState] = useState<SandboxListState>({ status: "checking" });
  const [checkAttempt, setCheckAttempt] = useState(0);
  const [scrolled, setScrolled] = useState(false);

  useBusyReporting(busy !== null, onBusyChange);

  useEffect(() => {
    let active = true;
    setListState({ status: "checking" });
    withActionTimeout(
      ACTION_TIMEOUT_MS,
      "Could not check existing sandboxes in time.",
      () => listSandboxes(),
    )
      .then((sandboxes) => {
        if (!active) return;
        setListState({
          status: "ready",
          names: new Set(sandboxes.map((sandbox) => sandbox.name)),
        });
      })
      .catch((failure: unknown) => {
        if (!active) return;
        setListState({ status: "failed", error: actionErrorMessage(failure) });
      });
    return () => {
      active = false;
    };
  }, [checkAttempt]);

  const resume = listState.status === "ready" && listState.names.has(name.trim());
  const credentials = template.credentials ?? [];
  const hasSecretsStep = !resume && credentials.length > 0;
  const activeStep: "details" | "secrets" = hasSecretsStep ? step : "details";
  const secretDraftError = hasSecretsStep ? launchSecretDraftError(secretDrafts) : null;
  const nameValid = sandboxNameError(name) === null;
  const workspaceValid =
    resume ||
    !hasPrimaryWorkspace ||
    mountless ||
    useSavedPath ||
    (isLocalFile ? Boolean(workspace.trim()) : absolutePathCheck(workspace, "workspace") === null);
  // A primary workspace is optional for mountless templates. An extra-only template needs the explicit mountless choice: attaching its folders cannot work, and dropping them silently would betray the saved configuration.
  const blockExtraOnly = extraOnly && !mountless;
  // Gate launching on a verified sandbox list so an unreadable list cannot silently present a resume as a fresh launch.
  const ready =
    nameValid &&
    listState.status === "ready" &&
    workspaceValid &&
    (resume || !blockExtraOnly);
  const mcpServers = template.mcpServers ?? [];
  const sandboxName = name.trim();
  const failed = attempted && busy === null && !launched && launchError !== null;
  // While the CLI runs and after it succeeds the form is gone, so the console takes the remaining pane height exactly like the wizard's launch screen.
  const fillConsole = busy === "launch" || launched;

  useEffect(() => {
    if (resume && step === "secrets") setStep("details");
  }, [resume, step]);

  useEffect(() => {
    if (launchError || launched) stage.current?.scrollTo({ top: 0 });
  }, [launchError, launched]);

  useEffect(() => {
    stage.current?.scrollTo({ top: 0 });
    setScrolled(false);
  }, [activeStep]);

  const updateSecretDraft = (service: string, draft: LaunchSecretDraft) => {
    setSecretDrafts((previous) => ({ ...previous, [service]: draft }));
  };

  const clearSecretDraft = (service: string) => {
    setSecretDrafts((previous) => {
      if (!(service in previous)) return previous;
      const next = { ...previous };
      delete next[service];
      return next;
    });
  };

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
          (blockExtraOnly
            ? "Docker Sandboxes requires a main workspace for additional workspaces. Add one by editing the template, or turn on the mountless option to drop them."
            : isLocalFile
              ? "Enter a workspace folder."
              : "Enter an absolute workspace folder."),
      );
      return;
    }
    if (hasSecretsStep && activeStep === "details") {
      setLaunchError(null);
      setStep("secrets");
      return;
    }
    if (secretDraftError) {
      setLaunchError(secretDraftError);
      return;
    }
    actionLock.current = true;
    setLaunchError(null);
    setLaunched(false);
    setResumed(false);
    setLaunchSummary(null);
    setAttempted(true);
    // An empty override is an explicit mountless launch. Omitting it keeps the template's saved mounts, and for linked local environment files lets sbx resolve unchanged relative paths directly against the environment file without an overlay.
    const trimmedWorkspace = workspace.trim();
    const workspaceOverride = mountless
      ? ""
      : hasPrimaryWorkspace && !useSavedPath ? trimmedWorkspace : undefined;
    try {
      if (hasSecretsStep) {
        const hasPendingSecrets = Object.values(secretDrafts).some((draft) =>
          Boolean(draft.value.trim()),
        );
        if (hasPendingSecrets) {
          setBusy("secrets");
          let savedAny = false;
          try {
            await saveLaunchSecrets(sandboxName, secretDrafts, (service) => {
              savedAny = true;
              if (mounted.current) clearSecretDraft(service);
            });
          } finally {
            if (savedAny && mounted.current) {
              setSecretsRefresh((token) => token + 1);
            }
          }
          if (!mounted.current) return;
        }
      }
      setBusy("launch");
      setAttempted(true);
      const outcome = await launchProgress.run((onProgress) =>
        launchTemplate(
          {
            id: template.id,
            name: sandboxName,
            ...(workspaceOverride !== undefined ? { workspace: workspaceOverride } : {}),
          },
          onProgress,
        ),
      );
      if (!mounted.current) return;
      setResumed(outcome.resumed);
      setLaunchSummary(outcome.summary || null);
      setLaunched(true);
    } catch (failure) {
      if (mounted.current) {
        setLaunchError(actionErrorMessage(failure));
        // Refresh the sandbox list so a sandbox created before start failed is reflected as resumable on retry.
        setCheckAttempt((attempt) => attempt + 1);
      }
    } finally {
      actionLock.current = false;
      if (mounted.current) setBusy(null);
    }
  };

  const intro = hasPrimaryWorkspace
    ? "Choose a name and workspace for this launch only."
    : extraOnly
      ? mountless
        ? `Choose a name. This mountless launch drops the ${additionalLabel}.`
        : `Choose a name. Docker Sandboxes needs a main workspace to attach the ${additionalLabel}.`
      : hasOtherMounts
        ? "Choose a name. This template’s host folders stay attached."
        : "Choose a name. This template has no host workspaces, so the sandbox is mountless.";

  let headerTitle = template.name;
  let headerSubtitle: ReactNode =
    activeStep === "secrets"
      ? `Review and set secrets for ${sandboxName} before launching.`
      : intro;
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
  } else if (busy === "secrets") {
    headerTitle = template.name;
    headerSubtitle = `Saving secrets for ${sandboxName}…`;
    headerSubtitleRole = "status";
  } else if (launched) {
    headerTitle = resumed ? "Sandbox resumed" : "Sandbox launched";
    headerSubtitle = resumed
      ? `${sandboxName} is running again.`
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

  const consoleLines = useMemo(() => {
    const base = launchProgress.lines;
    return launchSummary ? [...base, launchSummary] : base;
  }, [launchProgress.lines, launchSummary]);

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
        scrolled={scrolled && !fillConsole && !(hasSecretsStep && !launched)}
        className="launch-pane-head"
      />

      {hasSecretsStep && !fillConsole && !launched && (
        <nav className="launch-steps-bar" aria-label="Launch steps">
          <ol className="steps">
            <li>
              <button
                type="button"
                className={activeStep === "details" ? "current" : "complete"}
                aria-current={activeStep === "details" ? "step" : undefined}
                disabled={busy !== null}
                onClick={() => {
                  setLaunchError(null);
                  setStep("details");
                }}
              >
                <span className="step-number">
                  {activeStep === "secrets" ? <Icon name="check" size={14} /> : 1}
                </span>
                <span>Details</span>
              </button>
            </li>
            <li>
              <button
                type="button"
                className={activeStep === "secrets" ? "current" : undefined}
                aria-current={activeStep === "secrets" ? "step" : undefined}
                disabled={busy !== null || !ready}
                onClick={() => {
                  setLaunchError(null);
                  setStep("secrets");
                }}
              >
                <span className="step-number">2</span>
                <span>Secrets</span>
              </button>
            </li>
          </ol>
        </nav>
      )}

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
          {!fillConsole && !launched && activeStep === "secrets" && (
            <LaunchSecretsStep
              sandboxName={sandboxName}
              credentials={credentials}
              drafts={secretDrafts}
              disabled={busy !== null}
              refreshToken={secretsRefresh}
              onDraftChange={updateSecretDraft}
              onDraftClear={clearSecretDraft}
            />
          )}
          {!fillConsole && !launched && activeStep === "details" && (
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
                onChange={(event) => setName(event.target.value)}
                help="Start with a letter or number. Dots, underscores and hyphens are also allowed."
              />
              {listState.status === "checking" && (
                <p className="statusline" role="status">
                  <span className="spinner" /> Checking existing sandboxes…
                </p>
              )}
              {listState.status === "failed" && (
                <ErrorBanner
                  title="Couldn’t check whether this sandbox name already exists."
                  actionLabel="Check again"
                  onAction={() => setCheckAttempt((attempt) => attempt + 1)}
                >
                  <p>{listState.error}</p>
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
                  {extraOnly && (
                    <div className="banner" role="status">
                      <strong>Main workspace required</strong>
                      <p>
                        Docker Sandboxes requires a main workspace for additional workspaces,
                        so this template can’t attach the {additionalLabel}. Add one by editing
                        the template, or run this launch mountless to drop them.
                      </p>
                    </div>
                  )}
                  {!mountless && hasAdditionalWorkspaces && (
                    <>
                      <p className="help intro">
                        {extraOnly
                          ? "Additional workspaces in this template:"
                          : `This template has no primary workspace. It mounts ${additionalLabel} from this computer:`}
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
              {activeStep === "secrets" && (
                <button
                  type="button"
                  className="btn launch-back"
                  disabled={busy !== null}
                  onClick={() => {
                    setLaunchError(null);
                    setStep("details");
                  }}
                >
                  Back
                </button>
              )}
              <button type="button" className="btn" disabled={busy !== null} onClick={close}>
                Cancel
              </button>
              <button
                type="submit"
                className="btn primary"
                disabled={busy !== null || !ready || (activeStep === "secrets" && secretDraftError !== null)}
              >
                {busy === "secrets" ? (
                  <>
                    <span className="spinner" /> Saving secrets…
                  </>
                ) : busy === "launch" ? (
                  <>
                    <span className="spinner" /> Launching…
                  </>
                ) : activeStep === "details" && hasSecretsStep ? (
                  <>
                    Continue to secrets <Icon name="arrow" size={16} />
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
