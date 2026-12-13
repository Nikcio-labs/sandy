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

const STEPS = ["Providers", "Agent", "Tools", "Review"];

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

  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const body = stage.current;
    if (!body) return;
    body.scrollTop = 0;
    if (!inDialog) sectionRef.current?.scrollIntoView({ block: "start" });
    body.focus({ preventScroll: true });
  }, [step, saved, error, inDialog]);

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
      </header>
      <div className="wizardgrid">
        {!saved && (
          <div className="wizard-guide">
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
            <RecipeAside agent={agent} mixins={mixins} />
          </div>
        )}
        <div className="wizard-stage" ref={stage} tabIndex={-1} aria-labelledby={`${id}-title`}>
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
                <div className="panel catalog-panel">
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
                      editing={editing}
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
      </div>
    </section>
  );
}
