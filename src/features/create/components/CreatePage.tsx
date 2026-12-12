import { useEffect, useId, useRef } from "react";
import type { SavedTemplate } from "../../../domain/templates";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { useCreateFlow } from "../hooks/useCreateFlow";
import { DiscoveryStep } from "./DiscoveryStep";
import { AgentStep } from "./AgentStep";
import { MixinStep } from "./MixinStep";
import { ReviewStep } from "./ReviewStep";
import { FinishedPanel } from "./FinishedPanel";
import { RecipeAside } from "./RecipeAside";
import "./CreatePage.css";

export interface CreatePageProps {
  creatingTemplate?: boolean;
  onClose: () => void;
  onTemplates?: () => void;
  onBusyChange?: (busy: boolean) => void;
  /** Called with the sandbox name after the wizard launches one. */
  onLaunched?: (sandbox: string) => void;
  /** Called with the saved template once saving succeeds. */
  onSaved?: (template: SavedTemplate) => void;
  /** Present when the wizard edits an existing template instead of creating one. */
  templateId?: string;
  /** Dialog mode: the host dialog owns the close affordance and title. */
  inDialog?: boolean;
}

const STEPS = ["Providers", "Agent or workload", "Mixins & inputs", "Project & review"];

export default function CreatePage({
  creatingTemplate,
  onClose,
  onTemplates,
  onBusyChange,
  onLaunched,
  onSaved,
  templateId,
  inDialog = false,
}: CreatePageProps) {
  const id = useId();
  const flow = useCreateFlow({ onBusyChange, templateId, onSaved });
  const sectionRef = useRef<HTMLElement>(null);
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
    mcpServers,
    mcpServersLoading,
    mcpServersError,
    selectedMcpServers,
    toggleMcpServer,
    reloadMcpServers,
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
    changeArgument,
    inputValid,
    request,
    name,
    setName,
    workspace,
    setWorkspace,
    mountless,
    setMountless,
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

  // A step change swaps the whole panel below the shared heading, and the
  // scroll position belongs to the page (or host dialog), not the step —
  // otherwise a tall step leaves the next one opened mid-scroll. The scroller
  // is the nearest scrollable ancestor (the dialog body in the dialog, .main
  // on the page); the effect skips the first render, where the page is
  // already at the top.
  const stepRef = useRef(step);
  useEffect(() => {
    if (stepRef.current === step) return;
    stepRef.current = step;
    let scroller = sectionRef.current?.parentElement;
    while (scroller) {
      if (scroller.scrollHeight > scroller.clientHeight) break;
      scroller = scroller.parentElement;
    }
    scroller?.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  if (editing && !flow.loaded) {
    return error ? (
      <ErrorBanner title="Couldn’t open this template." actionLabel="Close" onAction={onClose}>
        <p>{error}</p>
      </ErrorBanner>
    ) : (
      <p role="status">Opening your template…</p>
    );
  }

  return (
    <section
      ref={sectionRef}
      className={`catalog-page ${inDialog ? "catalog-page-dialog" : "standalone-page"}`}
      aria-labelledby={`${id}-title`}
      aria-busy={busy !== null}
    >
      <header className="pagehead sectionhead catalog-page-heading">
        <div>
          <h1 id={`${id}-title`} className={inDialog ? "catalog-dialog-title" : undefined}>
            {saved
              ? "Your template is ready"
              : editing
                ? "Edit template"
                : creatingTemplate
                  ? "Create template"
                  : "Create a sandbox"}
          </h1>
        </div>
        {!inDialog && (
          <button type="button" className="btn" disabled={busy !== null} onClick={onClose}>
            <Icon name="close" size={16} /> {saved ? "Close" : "Cancel"}
          </button>
        )}
        {inDialog && (
          /* Hidden affordance the host dialog presses on Escape so the
             wizard's discard guard still runs. */
          <button
            type="button"
            className="sr-only"
            data-wizard-cancel
            disabled={busy !== null}
            onClick={() => {
              if (saved || step === 0) onClose();
            }}
          >
            Cancel wizard
          </button>
        )}
      </header>
      {!saved && (
        <ol className="steps" aria-label="Sandbox creation steps">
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
                {label}
              </button>
            </li>
          ))}
        </ol>
      )}
      {error && (
        <ErrorBanner
          title={saved ? "Launch needs attention." : "We couldn’t complete that step."}
          actionLabel={
            step === 0 && !saved ? (providers ? "Retry discovery" : "Try again") : undefined
          }
          disabled={busy !== null}
          onAction={
            step === 0 && !saved ? (providers ? () => void discover() : reloadProviders) : undefined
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
            <div className="panel catalog-panel">
              <h2>Providers</h2>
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
            <div className="panel catalog-panel">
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
              <div className="wizardgrid">
                <div>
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
                      onArgumentChange={changeArgument}
                      onBack={() => moveTo(1)}
                      onContinue={() => inputValid && moveTo(3)}
                    />
                  )}
                  {step === 3 && request && agent && (
                    <ReviewStep
                      agent={agent}
                      mixins={mixins}
                      selectedKits={flow.selectedKits}
                      name={name}
                      onName={setName}
                      workspace={workspace}
                      onWorkspace={setWorkspace}
                      mountless={mountless}
                      onMountless={setMountless}
                      savePath={savePath}
                      onSavePath={setSavePath}
                      editing={editing}
                      busy={busy !== null}
                      request={request}
                      mcpServers={mcpServers}
                      mcpServersLoading={mcpServersLoading}
                      mcpServersError={mcpServersError}
                      selectedMcpServers={selectedMcpServers}
                      onToggleMcpServer={toggleMcpServer}
                      onReloadMcpServers={reloadMcpServers}
                      onSubmit={(launch) => void submit(launch)}
                      onBrowse={(target) => void browse(target)}
                      onBack={() => moveTo(2)}
                    />
                  )}
                </div>
                <RecipeAside
                  agent={agent}
                  mixins={mixins}
                  workspace={workspace}
                  mountless={mountless}
                />
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
