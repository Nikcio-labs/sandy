import { useEffect, useId, useRef, useState } from "react";
import { EmptyIcon } from "../../../common/components/EmptyState";
import { Panel } from "../../../common/components/Panel";
import { Steps } from "../../../common/components/Steps";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { Spinner } from "../../../common/components/Progress";
import { Badge } from "../../../common/components/Badge";
import { Button } from "../../../common/components/Button";
import type { SavedTemplate } from "../../../domain/templates";
import { Dunes } from "../../../common/components/Dunes";
import Icon from "../../../common/components/Icon";
import { launchPhaseLabel } from "../../../common/components/LaunchConsole";
import { PaneHeader } from "../../../common/components/Pane";
import { useRailSlot } from "../../../common/components/RailSlot";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { useMediaQuery } from "../../../common/hooks/useMediaQuery";
import { LaunchSecretsStep, launchSecretDraftError } from "../../templates";
import { useCreateFlow } from "../hooks/useCreateFlow";
import { DiscoveryStep } from "./DiscoveryStep";
import { AgentStep } from "./AgentStep";
import { MixinStep } from "./MixinStep";
import { ReviewStep } from "./ReviewStep";
import { McpStep } from "./McpStep";
import { FinishedPanel } from "./FinishedPanel";
import { ActionBar, HelpText, StatusLine } from "../../../common/components/ActionBar";
import { Disclosure } from "../../../common/components/Disclosure";

export interface CreatePageProps {
  creatingTemplate?: boolean;
  /** Label for the pane header's back action (e.g. "Templates" or "Sandboxes"). */
  backLabel?: string;
  onClose: () => void;
  onTemplates?: () => void;
  onBusyChange?: (busy: boolean) => void;
  /** Called with the sandbox name after the wizard launches one. */
  onLaunched?: (sandbox: string) => void;
  /** Called with the saved template once saving succeeds. */
  onSaved?: (template: SavedTemplate) => void;
  /** Present when the wizard edits an existing template instead of creating one. */
  templateId?: string;
}

const STEPS = ["Providers", "Agent", "Tools", "MCPs", "Review"];
const WIDE_RAIL_QUERY = "(min-width: 980px) and (min-height: 661px)";

export default function CreatePage({
  creatingTemplate,
  backLabel,
  onClose,
  onTemplates,
  onBusyChange,
  onLaunched,
  onSaved,
  templateId,
}: CreatePageProps) {
  const id = useId();
  const railSlot = useRailSlot();
  const wideRail = useMediaQuery(WIDE_RAIL_QUERY);
  const flow = useCreateFlow({ onBusyChange, templateId, onSaved });
  const stage = useRef<HTMLDivElement>(null);
  const mountedStep = useRef(false);
  const [stageScrolled, setStageScrolled] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const advancedButtonRef = useRef<HTMLButtonElement>(null);
  const {
    editing,
    step,
    moveTo,
    busy,
    error,
    providers,
    providersLoading,
    reloadProviders,
    providerSelection,
    toggleProvider,
    trustedProviders,
    trustingProvider,
    reloadTrustedProviders,
    trustProvider,
    freshProvider,
    fetchFreshKits,
    catalog,
    discover,
    agents,
    agent,
    agentSearch,
    setAgentSearch,
    selectAgent,
    compatible,
    matchingMixins,
    mixinGroups,
    mixins,
    mixinSearch,
    setMixinSearch,
    providerFilter,
    setProviderFilter,
    providerLabel,
    toggleMixin,
    removeMixin,
    moveMixin,
    changeArgument,
    validation,
    request,
    name,
    setName,
    hasWorkspace,
    workspace,
    setWorkspace,
    workspaceClone,
    setWorkspaceClone,
    addMainWorkspace,
    removeMainWorkspace,
    additionalWorkspaces,
    addAdditionalWorkspace,
    updateAdditionalWorkspace,
    removeAdditionalWorkspace,
    savePath,
    setSavePath,
    submit,
    browse,
    saved,
    launchSecretsOpen,
    secretDrafts,
    secretsRefresh,
    updateSecretDraft,
    clearSecretDraft,
    beginLaunch,
    confirmLaunchWithSecrets,
    openLaunchSecrets,
    closeLaunchSecrets,
    launched,
    resumed,
    launchSummary,
    launchPhase,
    launchLines,
    copyNotice,
    retryLaunch,
    copy,
  } = flow;

  const resolvedBackLabel = backLabel ?? (creatingTemplate || editing ? "Templates" : "Sandboxes");
  const flowLabel = editing
    ? "Edit template"
    : creatingTemplate
      ? "Create template"
      : "Create a sandbox";
  const advancedDrawerId = `${id}-advanced-sidebar`;
  const hasCustomSavePath = !editing && Boolean(savePath.trim());

  useEffect(() => {
    if (step !== 4 || saved) setAdvancedOpen(false);
  }, [step, saved]);

  const previousError = useRef(error);

  useEffect(() => {
    if (!mountedStep.current) {
      mountedStep.current = true;
      return;
    }
    const body = stage.current;
    if (!body) return;
    body.scrollTop = 0;
    setStageScrolled(false);
    body.focus({ preventScroll: true });
  }, [step, saved, launchSecretsOpen]);

  useEffect(() => {
    if (previousError.current === error) return;
    previousError.current = error;
    const body = stage.current;
    if (!body) return;
    body.scrollTop = 0;
    setStageScrolled(false);
    // Advanced is a modal over the stage: errors raised inside it are shown in the drawer and must not pull focus behind the backdrop.
    if (advancedOpen && step === 4 && !saved) return;
    body.focus({ preventScroll: true });
  }, [error, advancedOpen, step, saved]);

  let headerContext: string | undefined;
  let headerLeading: ReactNode;
  let headerTitle = flowLabel;
  let headerSubtitle: ReactNode;
  let headerSubtitleRole: "status" | undefined;
  let headerActions: ReactNode;

  if (editing && !flow.loaded) {
    headerTitle = "Edit template";
  } else if (saved && launchSecretsOpen) {
    headerContext = flowLabel;
    headerLeading = (
      <EmptyIcon className="launch-status-icon">
        {busy === "secrets" ? (
          <Spinner className="launch-status-spinner" />
        ) : (
          <Icon name="key" size={22} />
        )}
      </EmptyIcon>
    );
    headerTitle = "Configure secrets";
    headerSubtitle =
      busy === "secrets"
        ? `Saving secrets for ${saved.name}…`
        : `${saved.name} is saved. Review and set credentials before launching.`;
    headerSubtitleRole = busy === "secrets" ? "status" : undefined;
  } else if (saved) {
    const attempted = launched || busy !== null || error !== null || launchLines.length > 0;
    const failed = attempted && busy === null && !launched && error !== null;
    const iconTone = launched ? "green" : failed ? "red" : "brand";
    headerContext = flowLabel;
    headerLeading = (
      <EmptyIcon tone={iconTone} className="launch-status-icon">
        {busy !== null ? (
          <Spinner className="launch-status-spinner" />
        ) : (
          <Icon name={launched ? "check" : failed ? "close" : "template"} size={22} />
        )}
      </EmptyIcon>
    );
    headerTitle =
      busy !== null
        ? "Launching sandbox"
        : launched
          ? resumed
            ? "Sandbox resumed"
            : "Sandbox launched"
          : failed
            ? "Launch failed"
            : editing
              ? "Template updated"
              : "Template saved";
    headerSubtitle =
      busy !== null
        ? (launchPhaseLabel(launchPhase) ?? "Launching your sandbox…")
        : launched
          ? resumed
            ? `${saved.name} is running again using its existing agent, kits, and workspace.`
            : `${saved.name} is ready in your sandboxes.`
          : failed
            ? `${saved.name} is saved. Review the console output and retry when ready.`
            : editing
              ? `${saved.name} was saved over its existing file. You can launch it now, or reuse it from Templates later.`
              : "You can launch this template now, or reuse it from Templates later.";
    headerSubtitleRole = attempted ? "status" : undefined;
  } else if (step === 0) {
    headerContext = flowLabel;
    headerTitle = "Choose kit providers";
    headerSubtitle =
      "These sources supply agents and tools. Changes here apply only to this setup.";
  } else if (catalog) {
    if (step === 1) {
      headerContext = flowLabel;
      headerTitle = "Choose an agent or workload";
    } else if (step === 2 && agent) {
      headerContext = flowLabel;
      headerTitle = "Choose tools";
      headerSubtitle = `Add tools for ${agent.name} and configure each mixin in place, or continue without extras.`;
      headerActions = (
        <div className="inline-flex items-center gap-1.5 max-[660px]:hidden" aria-label="Environment summary">
          <Badge>{agent.name}</Badge>
          {mixins.length > 0 && (
            <Badge variant="accent">
              {mixins.length} {mixins.length === 1 ? "tool" : "tools"}
            </Badge>
          )}
        </div>
      );
    } else if (step === 3 && agent) {
      headerContext = flowLabel;
      headerTitle = "Choose MCP servers";
      headerSubtitle =
        "Pick saved servers to load into new sandboxes, or continue without extras.";
    } else if (step === 4 && request && agent) {
      headerContext = flowLabel;
      headerTitle = "Review template";
      headerSubtitle = editing
        ? "Review your changes before updating the saved file."
        : "Name your template and optionally add workspaces.";
      headerActions = (
        <Button
          ref={advancedButtonRef}
          className="shrink-0"
          aria-expanded={advancedOpen}
          aria-controls={advancedDrawerId}
          disabled={busy !== null}
          onClick={() => setAdvancedOpen((open) => !open)}
        >
          <Icon name="settings" size={16} />
          <span>Advanced</span>
          {hasCustomSavePath && (
            <span
              className="review-advanced-dot size-1.5 shrink-0 rounded-pill bg-brand"
              role="img"
              aria-label="Custom save location set"
            />
          )}
        </Button>
      );
    }
  }

  const errorShownInAdvanced = step === 4 && advancedOpen && !saved;
  const stepsInRail = wideRail && railSlot !== null;
  const showSteps = !saved && (!editing || flow.loaded);
  const stepsList = (
    <Steps
      items={STEPS.map((label, index) => ({ label, complete: index < step, disabled: index > step }))}
      current={step}
      disabled={busy !== null}
      onSelect={moveTo}
    />
  );
  const railContent =
    showSteps && stepsInRail ? (
      <div className="flex min-h-0 flex-1 flex-col">
        <nav
          className="wizard-rail-steps overflow-y-auto px-3 pb-4 pt-5 [&_.steps_.current]:bg-brand-soft [&_.steps_.current]:text-brand-dark [&_.steps_button:enabled:not(.current):hover]:bg-surface-soft [&_.steps_button:not(.current):not(.complete)_.step-number]:border [&_.steps_button:not(.current):not(.complete)_.step-number]:border-line [&_.steps_button:not(.current):not(.complete)_.step-number]:bg-surface [&_.steps_button]:rounded-md [&_.steps_button]:border-0 [&_.steps_button]:p-[9px] [&_.steps]:m-0 [&_.steps]:grid-cols-1 [&_.steps]:gap-1"
          aria-label="Sandbox creation steps"
        >
          {stepsList}
        </nav>
        <div className="wizard-rail-dunes mt-auto shrink-0 border-t border-line [&_.dunes-sun]:top-2.5 [&_.dunes-sun]:size-[34px] [&_.dunes]:h-16">
          <Dunes awake={Boolean(agent)} />
        </div>
      </div>
    ) : null;
  const topStepsBar =
    showSteps && !stepsInRail ? (
      <nav
        className="wizard-steps-bar shrink-0 border-b border-line bg-paper px-[var(--wizard-pad)] py-1.5 [&_.steps_.current]:bg-brand-soft [&_.steps_.current]:text-brand-dark [&_.steps_button:enabled:not(.current):hover]:bg-surface-sunken [&_.steps_button]:rounded-md [&_.steps_button]:border-0 [&_.steps_button]:px-2.5 [&_.steps_button]:py-[7px] [&_.steps]:m-0 [&_.steps]:grid-cols-[repeat(5,minmax(0,1fr))] [&_.steps]:gap-1.5 max-[899px]:pb-2 max-[899px]:pt-1 max-[899px]:[&_.steps_button]:px-1.5 max-[899px]:[&_.steps_button]:py-[5px] max-[899px]:[&_.steps_button]:text-meta max-[480px]:[&_.steps_button]:flex-col max-[480px]:[&_.steps_button]:gap-0.5 max-[480px]:[&_.steps_button]:text-micro [@media(max-height:660px)]:pb-2 [@media(max-height:660px)]:pt-1 [@media(max-height:660px)]:[&_.steps_button]:px-1.5 [@media(max-height:660px)]:[&_.steps_button]:py-[5px] [@media(max-height:660px)]:[&_.steps_button]:text-meta"
        aria-label="Sandbox creation steps"
      >
        {stepsList}
      </nav>
    ) : null;

  return (
    <section
      className="pane catalog-page relative flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden bg-paper [--pane-pad-x:var(--gutter,clamp(24px,3vw,48px))] [--pane-pad-y:16px] [--wizard-pad:var(--pane-pad-x)] [--wizard-pad-y:16px] [&_.actionbar>.wizard-back]:mr-auto [&_.catalog-finished:not(.catalog-finished-launch)>:not(.actionbar)]:max-w-[760px] [&_.catalog-panel>.actionbar]:sticky [&_.catalog-panel>.actionbar]:bottom-0 [&_.catalog-panel>.actionbar]:z-[2] [&_.catalog-panel>.actionbar]:-mx-[var(--wizard-pad)] [&_.catalog-panel>.actionbar]:mt-auto [&_.catalog-panel>.actionbar]:min-h-[65px] [&_.catalog-panel>.actionbar]:justify-end [&_.catalog-panel>.actionbar]:gap-2.5 [&_.catalog-panel>.actionbar]:border-t [&_.catalog-panel>.actionbar]:border-line [&_.catalog-panel>.actionbar]:bg-paper [&_.catalog-panel>.actionbar]:px-[var(--wizard-pad)] [&_.catalog-panel>.actionbar]:py-[11px] [&_.catalog-panel>fieldset.catalog-unframed>:not(.actionbar):not(.options)]:max-w-[760px] [&_.catalog-panel>fieldset.catalog-unframed]:flex [&_.catalog-panel>fieldset.catalog-unframed]:flex-[1_0_auto] [&_.catalog-panel>fieldset.catalog-unframed]:flex-col [&_.catalog-panel]:flex [&_.catalog-panel]:min-w-0 [&_.catalog-panel]:flex-[1_0_auto] [&_.catalog-panel]:flex-col [&_.catalog-panel]:overflow-visible [&_.catalog-panel]:rounded-none [&_.catalog-panel]:border-0 [&_.catalog-panel]:bg-transparent [&_.catalog-panel]:p-0 [&_.catalog-panel]:shadow-none [&_.catalog-unframed>.actionbar]:sticky [&_.catalog-unframed>.actionbar]:bottom-0 [&_.catalog-unframed>.actionbar]:z-[2] [&_.catalog-unframed>.actionbar]:-mx-[var(--wizard-pad)] [&_.catalog-unframed>.actionbar]:mt-auto [&_.catalog-unframed>.actionbar]:min-h-[65px] [&_.catalog-unframed>.actionbar]:justify-end [&_.catalog-unframed>.actionbar]:gap-2.5 [&_.catalog-unframed>.actionbar]:border-t [&_.catalog-unframed>.actionbar]:border-line [&_.catalog-unframed>.actionbar]:bg-paper [&_.catalog-unframed>.actionbar]:px-[var(--wizard-pad)] [&_.catalog-unframed>.actionbar]:py-[11px] [&_.options]:grid-cols-[repeat(auto-fill,minmax(270px,1fr))] [&_.provider-sources]:mt-0 [&_.provider-sources]:max-w-[760px] max-medium:[--pane-pad-x:var(--gutter,20px)] max-medium:[--pane-pad-y:12px] max-narrow:[--pane-pad-x:12px] max-[899px]:[--wizard-pad-y:12px] max-[550px]:[&_.catalog-panel>.actionbar]:static max-[550px]:[&_.catalog-unframed>.actionbar]:static [@media(max-height:420px)]:[&_.catalog-panel>.actionbar]:static [@media(max-height:420px)]:[&_.catalog-unframed>.actionbar]:static [@media(max-height:660px)]:[--wizard-pad-y:12px]"
      aria-labelledby={`${id}-title`}
      aria-busy={busy !== null}
    >
      <PaneHeader
        label={headerTitle}
        backLabel={resolvedBackLabel}
        context={headerContext}
        leading={headerLeading}
        subtitle={headerSubtitle}
        subtitleRole={headerSubtitleRole}
        headingId={`${id}-title`}
        headingLevel={1}
        backDisabled={busy !== null}
        onBack={onClose}
        scrolled={stageScrolled && !topStepsBar}
        className="catalog-pane-head"
        actions={headerActions}
      />

      {railContent && railSlot && createPortal(railContent, railSlot)}

      {editing && !flow.loaded ? (
        <div
          className="wizard-stage flex min-h-0 min-w-0 flex-1 flex-col scroll-pb-[92px] scroll-pt-[var(--wizard-pad-y)] overflow-x-hidden overflow-y-auto px-[var(--wizard-pad)] pb-0 pt-[var(--wizard-pad-y)] focus:outline-none [&_.help.intro]:mb-3.5 [&_.help.intro]:leading-[1.5] [&_h2]:text-[22px]"
          ref={stage}
          tabIndex={-1}
        >
          {error ? (
            <ErrorBanner title="Couldn’t open this template." actionLabel="Close" onAction={onClose}>
              <p>{error}</p>
            </ErrorBanner>
          ) : (
            <StatusLine>
              <Spinner /> Opening your template…
            </StatusLine>
          )}
        </div>
      ) : (
        <>
          {topStepsBar}

          <div
            className="wizard-stage flex min-h-0 min-w-0 flex-1 flex-col scroll-pb-[92px] scroll-pt-[var(--wizard-pad-y)] overflow-x-hidden overflow-y-auto px-[var(--wizard-pad)] pb-0 pt-[var(--wizard-pad-y)] focus:outline-none [&_.help.intro]:mb-3.5 [&_.help.intro]:leading-[1.5] [&_h2]:text-[22px] [@media(min-height:421px)]:has-[>.catalog-finished-launch]:overflow-hidden [@media(min-height:421px)]:[&:has(>.catalog-finished-launch)>:not(.catalog-finished-launch):not(.banner)]:shrink-0 [@media(min-height:421px)]:[&:has(>.catalog-finished-launch)>.banner]:min-h-0 [@media(min-height:421px)]:[&:has(>.catalog-finished-launch)>.banner]:shrink [@media(min-height:421px)]:[&:has(>.catalog-finished-launch)>.banner]:overflow-y-auto [@media(min-height:421px)]:[&:has(>.catalog-finished-launch)>.catalog-finished-launch]:min-h-[160px] [@media(min-height:421px)]:[&:has(>.catalog-finished-launch)>.catalog-finished-launch]:flex-[1_1_0] [@media(min-width:900px)_and_(min-height:560px)]:has-[>.tools-step]:overflow-hidden [@media(min-width:900px)_and_(min-height:560px)]:[&:has(>.tools-step)>:not(.tools-step)]:shrink-0 [@media(min-width:900px)_and_(min-height:560px)]:[&:has(>.tools-step)>.tools-step]:min-h-0 [@media(min-width:900px)_and_(min-height:560px)]:[&:has(>.tools-step)>.tools-step]:flex-1"
            ref={stage}
            tabIndex={-1}
            aria-labelledby={`${id}-title`}
            onScroll={(event) => {
              const next = event.currentTarget.scrollTop > 0;
              setStageScrolled((previous) => (previous === next ? previous : next));
            }}
          >
            {error && !errorShownInAdvanced && (
              <ErrorBanner
                title={saved ? "Launch needs attention." : "We couldn’t complete that step."}
                focusable={Boolean(saved)}
                actionLabel={
                  step === 0 && !saved ? (providers ? "Retry discovery" : "Try again") : undefined
                }
                disabled={busy !== null}
                onAction={
                  step === 0 && !saved
                    ? providers
                      ? () => void discover()
                      : reloadProviders
                    : undefined
                }
              >
                <p>{error}</p>
              </ErrorBanner>
            )}
            {saved ? (
              launchSecretsOpen ? (
                <form
                  className="panel catalog-panel"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void confirmLaunchWithSecrets();
                  }}
                >
                  <LaunchSecretsStep
                    sandboxName={saved.name}
                    credentials={saved.credentials ?? []}
                    drafts={secretDrafts}
                    disabled={busy !== null}
                    refreshToken={secretsRefresh}
                    onDraftChange={updateSecretDraft}
                    onDraftClear={clearSecretDraft}
                  />
                  <ActionBar>
                    <Button
                      className="wizard-back"
                      disabled={busy !== null}
                      onClick={closeLaunchSecrets}
                    >
                      Back
                    </Button>
                    <Button disabled={busy !== null} onClick={onClose}>
                      Done
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={busy !== null || launchSecretDraftError(secretDrafts) !== null}
                    >
                      {busy === "secrets" ? (
                        <>
                          <Spinner /> Saving secrets…
                        </>
                      ) : (
                        "Launch sandbox"
                      )}
                    </Button>
                  </ActionBar>
                </form>
              ) : (
                <FinishedPanel
                  saved={saved}
                  launched={launched}
                  launchLines={launchLines}
                  launchSummary={launchSummary}
                  busy={busy !== null}
                  error={error}
                  copyNotice={copyNotice}
                  onBeginLaunch={() => void beginLaunch()}
                  onRetryLaunch={() => void retryLaunch()}
                  onConfigureSecrets={saved.credentials?.length ? openLaunchSecrets : undefined}
                  onCopy={() => void copy()}
                  onTemplates={onTemplates}
                  onClose={onClose}
                  onLaunched={onLaunched}
                />
              )
            ) : (
              <>
                {step === 0 && (
                  <Panel className="catalog-panel catalog-measure">
                    <DiscoveryStep
                      providers={providers}
                      selection={providerSelection}
                      trust={trustedProviders}
                      trusting={trustingProvider}
                      loading={providersLoading}
                      busy={busy !== null}
                      discovering={busy === "discover"}
                      freshProvider={freshProvider}
                      onToggleProvider={toggleProvider}
                      onTrustProvider={(provider) => void trustProvider(provider)}
                      onRetryTrust={reloadTrustedProviders}
                      onFetchFresh={(provider) => void fetchFreshKits(provider)}
                      onNext={() => void discover()}
                    />
                  </Panel>
                )}
                {step > 0 && !catalog && (
                  <Panel className="catalog-panel catalog-measure">
                    <HelpText intro>
                      No discovery results. Go back to Providers and choose Next again.
                    </HelpText>
                    <Button
                      variant="primary"
                      disabled={busy !== null}
                      onClick={() => moveTo(0)}
                    >
                      Back to providers
                    </Button>
                  </Panel>
                )}
                {step > 0 && catalog && (
                  <>
                    {catalog.warnings.length > 0 && (
                      <Disclosure
                        tone="warning"
                        className="mb-4"
                        summary={`Some providers need attention (${catalog.warnings.length})`}
                      >
                        <ul>
                          {catalog.warnings.map((warning, index) => (
                            <li key={index}>{warning}</li>
                          ))}
                        </ul>
                        <Button
                          variant="text"
                          disabled={busy !== null}
                          onClick={() => moveTo(0)}
                        >
                          Review providers and retry
                        </Button>
                      </Disclosure>
                    )}
                    {step === 1 && (
                      <AgentStep
                        agents={agents}
                        agent={agent}
                        search={agentSearch}
                        onSearch={setAgentSearch}
                        onSelect={selectAgent}
                        onBack={() => moveTo(0)}
                        onContinue={() => moveTo(2)}
                        onReviewSources={() => moveTo(0)}
                      />
                    )}
                    {step === 2 && agent && (
                      <MixinStep
                        agent={agent}
                        validation={validation}
                        providers={(providers ?? []).map((provider) => ({
                          ...provider,
                          enabled: providerSelection[provider.id] ?? provider.enabled,
                        }))}
                        onReplaceMixin={flow.replaceMixin}
                        compatible={compatible}
                        matchingMixins={matchingMixins}
                        mixinGroups={mixinGroups}
                        mixins={mixins}
                        search={mixinSearch}
                        onSearch={setMixinSearch}
                        providerFilter={providerFilter}
                        onProviderFilter={setProviderFilter}
                        providerLabel={providerLabel}
                        onToggleMixin={toggleMixin}
                        onRemoveMixin={removeMixin}
                        onMoveMixin={moveMixin}
                        onArgumentChange={changeArgument}
                        onBack={() => moveTo(1)}
                        onContinue={() => validation.inputValid && moveTo(3)}
                      />
                    )}
                    {step === 3 && agent && (
                      <McpStep
                        servers={flow.mcpServers}
                        error={flow.mcpServersError}
                        loading={flow.mcpServersLoading}
                        selected={flow.selectedMcpServers}
                        onToggle={flow.toggleMcpServer}
                        onRefresh={flow.reloadMcpServers}
                        onBack={() => moveTo(2)}
                        onContinue={() => moveTo(4)}
                      />
                    )}
                    {step === 4 && request && agent && (
                      <ReviewStep
                        agent={agent}
                        mixins={mixins}
                        selectedKits={flow.selectedKits}
                        name={name}
                        onName={setName}
                        hasWorkspace={hasWorkspace}
                        workspace={workspace}
                        workspaceClone={workspaceClone}
                        onAddMainWorkspace={addMainWorkspace}
                        onRemoveMainWorkspace={removeMainWorkspace}
                        onWorkspace={setWorkspace}
                        onWorkspaceClone={setWorkspaceClone}
                        additionalWorkspaces={additionalWorkspaces}
                        onAddAdditionalWorkspace={addAdditionalWorkspace}
                        onUpdateAdditionalWorkspace={updateAdditionalWorkspace}
                        onRemoveAdditionalWorkspace={removeAdditionalWorkspace}
                        savePath={savePath}
                        onSavePath={setSavePath}
                        editing={editing}
                        busy={busy !== null}
                        request={request}
                        error={error}
                        advancedOpen={advancedOpen}
                        advancedDrawerId={advancedDrawerId}
                        advancedButtonRef={advancedButtonRef}
                        onAdvancedOpenChange={setAdvancedOpen}
                        onSubmit={(launch) => void submit(launch)}
                        onBrowse={(target) => void browse(target)}
                        onBack={() => moveTo(3)}
                      />
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
