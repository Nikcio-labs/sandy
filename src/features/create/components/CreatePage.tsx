import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { SavedTemplate } from "../../../domain/templates";
import { Dunes } from "../../../common/components/Dunes";
import Icon from "../../../common/components/Icon";
import { PaneHeader } from "../../../common/components/Pane";
import { useRailSlot } from "../../../common/components/RailSlot";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { useMediaQuery } from "../../../common/hooks/useMediaQuery";
import { useCreateFlow } from "../hooks/useCreateFlow";
import { DiscoveryStep } from "./DiscoveryStep";
import { AgentStep } from "./AgentStep";
import { MixinStep } from "./MixinStep";
import { ReviewStep } from "./ReviewStep";
import { TemplateMcp } from "./TemplateMcp";
import { FinishedPanel } from "./FinishedPanel";
import "./CreatePage.css";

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

const STEPS = ["Providers", "Agent", "Tools", "Review"];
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
    inputValid,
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
    launched,
    launchPhase,
    launchOutput,
    copyNotice,
    retryLaunch,
    copy,
  } = flow;

  const resolvedBackLabel = backLabel ?? (creatingTemplate || editing ? "Templates" : "Sandboxes");
  const title = saved
    ? "Your template is ready"
    : editing
      ? "Edit template"
      : creatingTemplate
        ? "Create template"
        : "Create a sandbox";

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
  }, [step, saved, error]);

  const stepsInRail = wideRail && railSlot !== null;
  const showSteps = !saved && (!editing || flow.loaded);
  const stepsList = (
    <ol className="steps">
      {STEPS.map((label, index) => (
        <li key={label}>
          <button
            type="button"
            className={
              `${step === index ? "current" : ""} ${step > index ? "complete" : ""}`.trim() ||
              undefined
            }
            aria-current={step === index ? "step" : undefined}
            disabled={busy !== null || index > step}
            onClick={() => moveTo(index)}
          >
            <span className="step-number">
              {step > index ? <Icon name="check" size={14} /> : index + 1}
            </span>
            <span>{label}</span>
          </button>
        </li>
      ))}
    </ol>
  );
  const railContent =
    showSteps && stepsInRail ? (
      <div className="wizard-rail">
        <nav className="wizard-rail-steps" aria-label="Sandbox creation steps">
          {stepsList}
        </nav>
        <div className="wizard-rail-dunes">
          <Dunes awake={Boolean(agent)} />
        </div>
      </div>
    ) : null;
  const topStepsBar =
    showSteps && !stepsInRail ? (
      <nav className="wizard-steps-bar" aria-label="Sandbox creation steps">
        {stepsList}
      </nav>
    ) : null;

  return (
    <section
      className="pane catalog-page"
      aria-labelledby={`${id}-title`}
      aria-busy={busy !== null}
    >
      <PaneHeader
        label={title}
        backLabel={resolvedBackLabel}
        headingId={`${id}-title`}
        headingLevel={1}
        backDisabled={busy !== null}
        onBack={onClose}
        scrolled={stageScrolled && !topStepsBar}
        className="catalog-pane-head"
        actions={
          !saved && agent ? (
            <div className="wizard-summary" aria-label="Environment summary">
              <span className="badge">{agent.name}</span>
              {mixins.length > 0 && (
                <span className="badge accent">
                  {mixins.length} {mixins.length === 1 ? "tool" : "tools"}
                </span>
              )}
            </div>
          ) : undefined
        }
      />

      {railContent && railSlot && createPortal(railContent, railSlot)}

      {editing && !flow.loaded ? (
        <div className="wizard-stage" ref={stage} tabIndex={-1}>
          {error ? (
            <ErrorBanner title="Couldn’t open this template." actionLabel="Close" onAction={onClose}>
              <p>{error}</p>
            </ErrorBanner>
          ) : (
            <p className="statusline" role="status">
              <span className="spinner" /> Opening your template…
            </p>
          )}
        </div>
      ) : (
        <>
          {topStepsBar}

          <div
            className="wizard-stage"
            ref={stage}
            tabIndex={-1}
            aria-labelledby={`${id}-title`}
            onScroll={(event) => {
              const next = event.currentTarget.scrollTop > 0;
              setStageScrolled((previous) => (previous === next ? previous : next));
            }}
          >
            {error && (
              <ErrorBanner
                title={saved ? "Launch needs attention." : "We couldn’t complete that step."}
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
              <FinishedPanel
                saved={saved}
                launched={launched}
                launchPhase={launchPhase}
                launchOutput={launchOutput}
                busy={busy !== null}
                error={error}
                copyNotice={copyNotice}
                edited={editing}
                onRetryLaunch={() => void retryLaunch()}
                onCopy={() => void copy()}
                onTemplates={onTemplates}
                onClose={onClose}
                onLaunched={onLaunched}
              />
            ) : (
              <>
                {step === 0 && (
                  <div className="panel catalog-panel catalog-measure">
                    <h2>Choose kit providers</h2>
                    <p className="help intro">
                      These sources supply agents and tools. Changes here apply only to this setup.
                    </p>
                    <DiscoveryStep
                      providers={providers}
                      selection={providerSelection}
                      trusted={trustedProviders}
                      trusting={trustingProvider}
                      loading={providersLoading}
                      busy={busy !== null}
                      discovering={busy === "discover"}
                      freshProvider={freshProvider}
                      onToggleProvider={toggleProvider}
                      onTrustProvider={(provider) => void trustProvider(provider)}
                      onFetchFresh={(provider) => void fetchFreshKits(provider)}
                      onNext={() => void discover()}
                    />
                  </div>
                )}
                {step > 0 && !catalog && (
                  <div className="panel catalog-panel catalog-measure">
                    <p className="help intro">
                      No discovery results. Go back to Providers and choose Next again.
                    </p>
                    <button
                      type="button"
                      className="btn primary"
                      disabled={busy !== null}
                      onClick={() => moveTo(0)}
                    >
                      Back to providers
                    </button>
                  </div>
                )}
                {step > 0 && catalog && (
                  <>
                    {catalog.warnings.length > 0 && (
                      <details className="warnings">
                        <summary>Some providers need attention ({catalog.warnings.length})</summary>
                        <ul>
                          {catalog.warnings.map((warning, index) => (
                            <li key={index}>{warning}</li>
                          ))}
                        </ul>
                        <button
                          type="button"
                          className="textbtn"
                          disabled={busy !== null}
                          onClick={() => moveTo(0)}
                        >
                          Review providers and retry
                        </button>
                      </details>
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
                        inputValid={inputValid}
                        providers={(providers ?? []).map((provider) => ({
                          ...provider,
                          enabled: providerSelection[provider.id] ?? provider.enabled,
                        }))}
                        onReplaceMixin={flow.replaceMixin}
                        compatible={compatible}
                        matchingMixins={matchingMixins}
                        mixinGroups={mixinGroups}
                        mixins={mixins}
                        values={flow.values}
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
                        onContinue={() => inputValid && moveTo(3)}
                      />
                    )}
                    {step === 3 && request && agent && (
                      <ReviewStep
                        mcp={
                          <TemplateMcp
                            servers={flow.mcpServers}
                            error={flow.mcpServersError}
                            loading={flow.mcpServersLoading}
                            selected={flow.selectedMcpServers}
                            onToggle={flow.toggleMcpServer}
                            onRefresh={flow.reloadMcpServers}
                          />
                        }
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
                        onSubmit={(launch) => void submit(launch)}
                        onBrowse={(target) => void browse(target)}
                        onBack={() => moveTo(2)}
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
