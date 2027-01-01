import { useEffect, useId, useMemo, useRef, useState } from "react";
import { EmptyIcon } from "../../../common/components/EmptyState";
import { Steps } from "../../../common/components/Steps";
import type { FormEvent, ReactNode } from "react";
import { Spinner } from "../../../common/components/Progress";
import { Badge } from "../../../common/components/Badge";
import { Banner } from "../../../common/components/Banner";
import { Button } from "../../../common/components/Button";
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
import { ActionBar, Fieldset, HelpText, StatusLine } from "../../../common/components/ActionBar";
import { DescriptionList } from "../../../common/components/DescriptionList";
import { cn } from "../../../common/lib/cn";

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
      <EmptyIcon className="launch-status-icon">
        <Spinner className="launch-status-spinner" />
      </EmptyIcon>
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
      <EmptyIcon tone="green" className="launch-status-icon">
        <Icon name="check" size={22} />
      </EmptyIcon>
    );
  } else if (failed) {
    headerTitle = "Launch failed";
    headerSubtitle = "Review the console output, then edit the details or retry.";
    headerSubtitleRole = "status";
    headerLeading = (
      <EmptyIcon tone="red" className="launch-status-icon">
        <Icon name="close" size={22} />
      </EmptyIcon>
    );
  }

  const consoleLines = useMemo(() => {
    const base = launchProgress.lines;
    return launchSummary ? [...base, launchSummary] : base;
  }, [launchProgress.lines, launchSummary]);

  const mountList = (
    <ul className="mb-2.5 mt-1.5 flex list-none flex-col gap-1 p-0 text-meta">
      {template.additionalWorkspaces.map((mount, index) => (
        <li key={`${mount.path}-${index}`} className="flex flex-wrap items-center gap-1.5">
          <code>{mount.path}</code>
          {mount.target && (
            <span>
              {" → "}
              <code>{mount.target}</code>
            </span>
          )}
          {mount.readOnly && <Badge>Read-only</Badge>}
        </li>
      ))}
    </ul>
  );

  return (
    <section
      className="pane launch-page flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden bg-paper [--pane-pad-x:var(--gutter,clamp(24px,3vw,48px))] [--pane-pad-y:16px] [--launch-pad-y:var(--pane-pad-y)] max-medium:[--pane-pad-x:var(--gutter,20px)] max-medium:[--pane-pad-y:12px] max-narrow:[--pane-pad-x:12px]"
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
        <nav
          className="launch-steps-bar shrink-0 border-b border-line bg-paper px-[var(--pane-pad-x)] py-1.5 [&_.steps]:m-0 [&_.steps]:grid-cols-[repeat(2,minmax(0,200px))] [&_.steps]:gap-1.5 [&_.steps_.current]:bg-brand-soft [&_.steps_.current]:text-brand-dark [&_.steps_button]:rounded-md [&_.steps_button]:border-0 [&_.steps_button]:px-2.5 [&_.steps_button]:py-[7px] [&_.steps_button:enabled:not(.current):hover]:bg-surface-sunken"
          aria-label="Launch steps"
        >
          <Steps
            items={[{ label: "Details", complete: activeStep === "secrets" }, { label: "Secrets", disabled: !ready }]}
            current={activeStep === "details" ? 0 : 1}
            disabled={busy !== null}
            onSelect={(index) => {
              setLaunchError(null);
              setStep(index === 0 ? "details" : "secrets");
            }}
          />
        </nav>
      )}

      <div
        ref={stage}
        className={cn(
          "launch-stage flex min-h-0 min-w-0 flex-1 flex-col scroll-pb-[92px] scroll-pt-[var(--launch-pad-y)] overflow-x-hidden overflow-y-auto px-[var(--pane-pad-x)] pb-0 pt-[var(--launch-pad-y)] focus:outline-none",
          fillConsole && "[@media(min-height:421px)]:overflow-hidden",
        )}
        tabIndex={-1}
        onScroll={(event) => {
          const next = event.currentTarget.scrollTop > 0;
          setScrolled((previous) => (previous === next ? previous : next));
        }}
      >
        <form
          className={cn(
            "launch-panel flex min-w-0 flex-[1_0_auto] flex-col",
            fillConsole && "[@media(min-height:421px)]:min-h-0 [@media(min-height:421px)]:flex-[1_1_0]",
          )}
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
            <Fieldset framed={false} className="max-w-[760px]" disabled={busy !== null}>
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
                <StatusLine>
                  <Spinner /> Checking existing sandboxes…
                </StatusLine>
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
                <DescriptionList className="mb-4 mt-0 grid-cols-[112px_minmax(0,1fr)]">
                  <dt>MCP servers</dt>
                  <dd>
                    {mcpServers.join(", ")}
                    <span className="mt-xs block text-body-sm font-normal leading-relaxed text-muted [overflow-wrap:anywhere]">
                      Added when a new sandbox starts. Resuming keeps its current servers.
                    </span>
                  </dd>
                </DescriptionList>
              )}
              {resume ? (
                <Banner role="status">
                  <strong>Resume {sandboxName}</strong>
                  <p>
                    This sandbox keeps its agent, kits, workspace and MCP servers. Choose another
                    name to create a new sandbox.
                  </p>
                </Banner>
              ) : hasPrimaryWorkspace ? (
                <>
                  <CheckboxField
                    id={`${id}-launch-mountless`}
                    checked={mountless}
                    onChange={(event) => setMountless(event.target.checked)}
                    label="Run without a workspace (mountless)"
                  />
                  {mountless ? (
                    <HelpText>
                      {hasAdditionalWorkspaces
                        ? `No folder from this computer will be shared, including the ${additionalLabel}.`
                        : "No folder from this computer will be shared."}
                    </HelpText>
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
                        <div className="mt-2.5">
                          <HelpText className="m-0">
                            Also mounts {additionalLabel} from this computer:
                          </HelpText>
                          {mountList}
                        </div>
                      )}
                    </>
                  )}
                </>
              ) : hasOtherMounts ? (
                <>
                  {extraOnly && (
                    <Banner role="status">
                      <strong>Main workspace required</strong>
                      <p>
                        Docker Sandboxes requires a main workspace for additional workspaces,
                        so this template can’t attach the {additionalLabel}. Add one by editing
                        the template, or run this launch mountless to drop them.
                      </p>
                    </Banner>
                  )}
                  {!mountless && hasAdditionalWorkspaces && (
                    <>
                      <HelpText intro>
                        {extraOnly
                          ? "Additional workspaces in this template:"
                          : `This template has no primary workspace. It mounts ${additionalLabel} from this computer:`}
                      </HelpText>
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
                    <HelpText>No folder from this computer will be shared.</HelpText>
                  )}
                </>
              ) : null}
              {!resume && !mountless && kitMounts.length > 0 && (
                <div className="mt-2.5">
                  <HelpText className="m-0">Kit mounts from this computer:</HelpText>
                  <ul className="mb-2.5 mt-1.5 flex list-none flex-col gap-1 p-0 text-meta">
                    {kitMounts.map((host, index) => (
                      <li key={index} className="flex flex-wrap items-center gap-1.5">
                        <code>{host}</code>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Fieldset>
          )}
          {attempted && (
            <LaunchConsole
              phase={null}
              lines={consoleLines}
              className={cn(
                "mb-[var(--launch-pad-y)] flex min-h-[180px] flex-col",
                fillConsole &&
                  "[@media(min-height:421px)]:mb-0 [@media(min-height:421px)]:min-h-[180px] [@media(min-height:421px)]:flex-[1_1_0] [@media(min-height:421px)]:[&_.console]:m-0 [@media(min-height:421px)]:[&_.console]:min-h-0 [@media(min-height:421px)]:[&_.console]:max-h-none [@media(min-height:421px)]:[&_.console]:flex-[1_1_0]",
              )}
              emptyText={
                launchError ? "The CLI reported no console output." : "Waiting for sbx output…"
              }
            />
          )}
          {busy === "workspace" && (
            <StatusLine>
              <Spinner /> Choose a workspace in the folder picker…
            </StatusLine>
          )}
          {launched ? (
            <ActionBar
              align="end"
              className={cn(
                "launch-actions sticky bottom-0 z-[2] -mx-[var(--pane-pad-x)] mt-auto min-h-[65px] gap-2.5 border-t border-line bg-paper px-[var(--pane-pad-x)] py-[11px] max-[550px]:static [@media(max-height:420px)]:static",
                fillConsole && "[@media(min-height:421px)]:mt-0",
              )}
            >
              <Button onClick={close}>
                Close
              </Button>
              <Button variant="primary" onClick={() => onLaunched(sandboxName)}>
                View sandbox
              </Button>
            </ActionBar>
          ) : (
            <ActionBar
              align="end"
              className={cn(
                "launch-actions sticky bottom-0 z-[2] -mx-[var(--pane-pad-x)] mt-auto min-h-[65px] gap-2.5 border-t border-line bg-paper px-[var(--pane-pad-x)] py-[11px] max-[550px]:static [@media(max-height:420px)]:static",
                fillConsole && "[@media(min-height:421px)]:mt-0",
              )}
            >
              {activeStep === "secrets" && (
                <Button
                  className="mr-auto"
                  disabled={busy !== null}
                  onClick={() => {
                    setLaunchError(null);
                    setStep("details");
                  }}
                >
                  Back
                </Button>
              )}
              <Button disabled={busy !== null} onClick={close}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={busy !== null || !ready || (activeStep === "secrets" && secretDraftError !== null)}
              >
                {busy === "secrets" ? (
                  <>
                    <Spinner /> Saving secrets…
                  </>
                ) : busy === "launch" ? (
                  <>
                    <Spinner /> Launching…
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
              </Button>
            </ActionBar>
          )}
        </form>
      </div>
    </section>
  );
}
