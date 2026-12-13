import { useEffect, useId, useRef, useState } from "react";
import type { PointerEvent } from "react";
import type { Provider } from "../../../domain/catalog";
import type { KitArguments, KitOption } from "../kit";
import { kitArgumentsValid, kitInputIssue, kitLabel, mixinIdentity, sameMixin } from "../kit";
import Icon from "../../../common/components/Icon";
import { OptionCard } from "../../../common/components/OptionCard";
import { SearchField } from "../../../common/components/SearchField";
import { SelectField } from "../../../common/components/SelectField";
import { KitInputs, summarizeKitInputs } from "./KitInputs";
import { useProviderVersions } from "./MixinVersionPicker";
import { SelectedMixinCard } from "./SelectedMixinCard";
import "./MixinStep.css";

const AGENT_CARD_KEY = "__agent__";

const hasRequiredArguments = (kit: KitOption) =>
  kit.arguments.some((argument) => argument.required);

function initialExpandedKey(agent: KitOption, mixins: KitOption[], values: KitArguments): string | null {
  if (agent.arguments.length > 0 && !kitArgumentsValid(agent, values)) {
    return AGENT_CARD_KEY;
  }
  const invalidMixin = mixins.find((kit) => !kitArgumentsValid(kit, values));
  return invalidMixin ? mixinIdentity(invalidMixin) : null;
}

export function MixinStep({
  agent,
  inputValid,
  providers,
  compatible,
  matchingMixins,
  mixinGroups,
  mixins,
  values,
  search,
  onSearch,
  providerFilter,
  onProviderFilter,
  providerLabel,
  onToggleMixin,
  onRemoveMixin,
  onReplaceMixin,
  onMoveMixin,
  onArgumentChange,
  onBack,
  onContinue,
}: {
  agent: KitOption;
  inputValid: boolean;
  providers: Provider[];
  compatible: KitOption[];
  matchingMixins: KitOption[];
  mixinGroups: string[];
  mixins: KitOption[];
  values: KitArguments;
  search: string;
  onSearch: (value: string) => void;
  providerFilter: string;
  onProviderFilter: (value: string) => void;
  providerLabel: (providerId: string) => string;
  onToggleMixin: (kit: KitOption, checked: boolean) => void;
  onRemoveMixin: (kit: KitOption) => void;
  onReplaceMixin: (oldKit: KitOption, nextKit: KitOption) => void;
  onMoveMixin: (fromIndex: number, toIndex: number) => void;
  onArgumentChange: (kitId: string, argument: string, value: string) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const suppressClickRef = useRef(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(() =>
    initialExpandedKey(agent, mixins, values),
  );
  const [drag, setDrag] = useState<{ fromIndex: number; slot: number } | null>(null);
  const [reorderNotice, setReorderNotice] = useState("");
  // A failed continue reveals every input error, including pattern mismatches
  // that otherwise wait for an edit.
  const [showInputValidation, setShowInputValidation] = useState(false);
  const providerVersionsState = useProviderVersions(providers, mixins);

  useEffect(() => () => dragCleanupRef.current?.(), []);

  // An older saved pin and the configured release share a single catalog row.
  const allTools = compatible.filter(
    (kit, index) => compatible.findIndex((other) => sameMixin(kit, other)) === index,
  );
  const groups = matchingMixins.filter(
    (kit, index) => matchingMixins.findIndex((other) => sameMixin(kit, other)) === index,
  );
  const sourceProviders = [...new Set(compatible.map((kit) => kit.providerId))];
  const showProviderFilter = sourceProviders.length > 1;
  const configuredVersion = (kit: KitOption) =>
    compatible.find((candidate) => sameMixin(candidate, kit)) ?? null;

  const agentValid = kitArgumentsValid(agent, values);
  const agentIssue = kitInputIssue(agent, values);
  const agentExpanded = expandedKey === AGENT_CARD_KEY;
  const hasExpandedCard =
    (agentExpanded && agent.arguments.length > 0) ||
    mixins.some((kit) => mixinIdentity(kit) === expandedKey && kit.arguments.length > 0);
  const agentSummaries = summarizeKitInputs(agent, values);
  const agentConfigured = agentSummaries.filter((item) => item.value !== "");
  const agentSummaryText =
    agentIssue === "missing"
      ? "Complete required settings"
      : agentIssue === "invalid"
        ? `Check ${agentSummaries
            .filter((item) => item.invalid)
            .map((item) => item.name)
            .join(", ")}`
        : agentConfigured.length > 0
          ? agentConfigured.map((item) => `${item.name}: ${item.value}`).join(" · ")
          : `${agent.arguments.length} optional ${agent.arguments.length === 1 ? "setting" : "settings"}`;
  const missingInputs =
    !inputValid &&
    [agent, ...mixins].some((kit) => kitInputIssue(kit, values) === "missing");

  const toggleCard = (key: string) => {
    setExpandedKey((previous) => (previous === key ? null : key));
  };

  const handleToggleMixin = (kit: KitOption, checked: boolean) => {
    const key = mixinIdentity(kit);
    onToggleMixin(kit, checked);
    if (checked) {
      // Minimize any open card whenever another tool is selected; only expand
      // the newly added tool automatically when it has required settings.
      setExpandedKey(hasRequiredArguments(kit) ? key : null);
      requestAnimationFrame(() => {
        formRef.current
          ?.querySelector<HTMLElement>(`[data-mixin-card="${CSS.escape(key)}"]`)
          ?.scrollIntoView({ block: "nearest" });
      });
    } else {
      setExpandedKey((previous) => (previous === key ? null : previous));
    }
  };

  const handleRemoveMixin = (kit: KitOption) => {
    const key = mixinIdentity(kit);
    onRemoveMixin(kit);
    setExpandedKey((previous) => (previous === key ? null : previous));
  };

  const handleReplaceMixin = (oldKit: KitOption, nextKit: KitOption) => {
    const key = mixinIdentity(nextKit);
    onReplaceMixin(oldKit, nextKit);
    if (nextKit.arguments.length === 0) {
      setExpandedKey((previous) => (previous === key ? null : previous));
    }
  };

  const handleMoveMixin = (fromIndex: number, toIndex: number) => {
    const moved = mixins[fromIndex];
    if (!moved || fromIndex === toIndex || toIndex < 0 || toIndex >= mixins.length) return;
    onMoveMixin(fromIndex, toIndex);
    setReorderNotice(
      `Moved ${kitLabel(moved, configuredVersion(moved))} to position ${toIndex + 1} of ${mixins.length}.`,
    );
  };

  const startRowDrag = (fromIndex: number, event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || mixins.length <= 1) return;
    if (
      (event.target as Element | null)?.closest(
        "select, input, textarea, .mixin-remove, .select-control",
      )
    ) {
      return;
    }

    dragCleanupRef.current?.();
    const startX = event.clientX;
    const startY = event.clientY;
    let active = false;
    let currentSlot = fromIndex;

    const computeSlot = (clientY: number) => {
      const cards = listRef.current?.querySelectorAll<HTMLLIElement>(":scope > li.mixin-card");
      if (!cards || !cards.length) return fromIndex;
      for (let i = 0; i < cards.length; i += 1) {
        const rect = cards[i].getBoundingClientRect();
        // Bias the threshold toward the direction of travel so dragging onto
        // the center of an adjacent row always moves past it.
        const factor = i < fromIndex ? 0.6 : i > fromIndex ? 0.4 : 0.5;
        if (clientY < rect.top + rect.height * factor) return i;
      }
      return cards.length;
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
      dragCleanupRef.current = null;
    };

    const finish = (commit: boolean) => {
      cleanup();
      if (!active) return;
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
      setDrag(null);
      if (commit && currentSlot !== fromIndex && currentSlot !== fromIndex + 1) {
        const toIndex = currentSlot < fromIndex ? currentSlot : currentSlot - 1;
        handleMoveMixin(fromIndex, toIndex);
      }
    };

    const onPointerMove = (moveEvent: globalThis.PointerEvent) => {
      if (!active) {
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 5) return;
        active = true;
        moveEvent.preventDefault();
        currentSlot = computeSlot(moveEvent.clientY);
        setDrag({ fromIndex, slot: currentSlot });
        return;
      }
      moveEvent.preventDefault();
      const nextSlot = computeSlot(moveEvent.clientY);
      if (nextSlot !== currentSlot) {
        currentSlot = nextSlot;
        setDrag({ fromIndex, slot: nextSlot });
      }
    };

    const onPointerUp = () => finish(true);
    const onPointerCancel = () => finish(false);
    const onKeyDown = (keyEvent: globalThis.KeyboardEvent) => {
      if (keyEvent.key === "Escape") finish(false);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKeyDown);
    dragCleanupRef.current = cleanup;
  };

  const revealInvalidInputs = () => {
    const firstInvalidKey =
      agent.arguments.length > 0 && !agentValid
        ? AGENT_CARD_KEY
        : (() => {
            const invalidMixin = mixins.find((kit) => !kitArgumentsValid(kit, values));
            return invalidMixin ? mixinIdentity(invalidMixin) : null;
          })();
    if (!firstInvalidKey) return;
    setExpandedKey(firstInvalidKey);
    requestAnimationFrame(() => {
      const firstInvalid = formRef.current?.querySelector<HTMLElement>(
        '.mixin-card [aria-invalid="true"]',
      );
      firstInvalid?.focus();
      firstInvalid?.scrollIntoView({ block: "center" });
    });
  };

  const renderCatalogItems = (items: KitOption[]) =>
    items.map((kit) => {
      const selected = mixins.find((item) => sameMixin(item, kit));
      const current = selected ?? kit;
      const duplicateName =
        !selected &&
        (agent.name === current.name || mixins.some((item) => item.name === current.name));
      const selectedIssue = selected ? kitInputIssue(selected, values) : null;
      const argCount = current.arguments.length;
      const label = kitLabel(current, kit);
      return (
        <OptionCard
          variant="tool"
          type="checkbox"
          key={kit.id}
          checked={Boolean(selected)}
          disabled={duplicateName}
          className={`${duplicateName ? "disabled" : ""}`}
          onChange={(next) => handleToggleMixin(current, next)}
        >
          <span className="tool-check" aria-hidden="true">
            <Icon name={selected ? "check" : "plus"} size={13} />
          </span>
          <span className="tool-option-body">
            <span className="tool-option-head">
              <strong>{label}</strong>
              {argCount > 0 && (
                <span className="badge">
                  {argCount} {argCount === 1 ? "setting" : "settings"}
                </span>
              )}
              {selectedIssue && (
                <span className="badge danger">
                  {selectedIssue === "missing" ? "Required" : "Invalid"}
                </span>
              )}
            </span>
            {current.description && (
              <span className="help tool-option-desc">{current.description}</span>
            )}
            {duplicateName && (
              <span className="help">Another tool with this name is already selected.</span>
            )}
          </span>
        </OptionCard>
      );
    });

  return (
    <form
      ref={formRef}
      className="panel catalog-panel tools-step"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!inputValid) {
          setShowInputValidation(true);
          revealInvalidInputs();
        } else {
          onContinue();
        }
      }}
    >
      <div className={`tools-workbench ${hasExpandedCard ? "details-wide" : ""}`}>
        <section className="tools-pane tools-catalog-pane" aria-labelledby={`${id}-catalog-title`}>
          <div className="tools-pane-head tools-catalog-head">
            <h2 id={`${id}-catalog-title`}>Available tools</h2>
            <span className="badge">
              {groups.length === allTools.length
                ? allTools.length
                : `${groups.length} / ${allTools.length}`}
            </span>
            <div className="tools-catalog-controls">
              {showProviderFilter && (
                <SelectField
                  id={`${id}-provider-filter`}
                  containerClassName="tools-provider-filter"
                  label="Filter by provider"
                  hideLabel
                  value={providerFilter}
                  onChange={(event) => onProviderFilter(event.target.value)}
                >
                  <option value="">All providers</option>
                  {sourceProviders.map((providerId) => (
                    <option key={providerId} value={providerId}>
                      {providerLabel(providerId)}
                    </option>
                  ))}
                </SelectField>
              )}
              <SearchField
                id={`${id}-mixin-search`}
                value={search}
                onChange={onSearch}
                placeholder="Search tools…"
                label="Search tools"
              />
            </div>
          </div>

          <div className="tools-pane-scroll">
            {groups.length > 0 ? (
              !showProviderFilter ? (
                <div className="tool-catalog">{renderCatalogItems(groups)}</div>
              ) : (
                mixinGroups.map((providerId) => {
                  const items = groups.filter((group) => group.providerId === providerId);
                  return (
                    items.length > 0 && (
                      <fieldset className="catalog-unframed tools-provider-group" key={providerId}>
                        <legend>{providerLabel(providerId)}</legend>
                        <div className="tool-catalog">{renderCatalogItems(items)}</div>
                      </fieldset>
                    )
                  );
                })
              )
            ) : (
              <div className="note tools-catalog-empty">
                <p>
                  {compatible.length
                    ? "No tools match these filters."
                    : `No optional tools are available for ${agent.name}. You can continue without them.`}
                </p>
                {(search || (showProviderFilter && providerFilter)) && (
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => {
                      onSearch("");
                      onProviderFilter("");
                    }}
                  >
                    Clear filters
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        <aside
          className={`tools-pane tools-selected-pane ${hasExpandedCard ? "is-wide" : "is-compact"}`}
          aria-labelledby={`${id}-selected-title`}
        >
          <div className="tools-pane-head">
            <h2 id={`${id}-selected-title`}>Selected tools</h2>
            <span className="badge accent">{mixins.length}</span>
            {mixins.length > 1 && <span className="tools-pane-hint">Drag to reorder</span>}
          </div>

          <span className="sr-only" role="status" aria-live="polite">
            {reorderNotice}
          </span>

          <div className="tools-pane-scroll">
            {agent.arguments.length > 0 && (
              <div
                className={`mixin-card agent-settings-card ${agentExpanded ? "expanded" : ""} ${!agentValid ? "invalid" : ""}`}
                data-mixin-card={AGENT_CARD_KEY}
              >
                <div
                  className="mixin-card-head expandable"
                  onClick={(event) => {
                    if ((event.target as Element | null)?.closest("button, select, input, a")) {
                      return;
                    }
                    toggleCard(AGENT_CARD_KEY);
                  }}
                >
                  <div className="mixin-card-main">
                    <div className="mixin-card-title-row">
                      <button
                        type="button"
                        className="mixin-card-toggle"
                        aria-expanded={agentExpanded}
                        aria-controls={`${id}-agent-body`}
                        onClick={() => toggleCard(AGENT_CARD_KEY)}
                      >
                        <strong>{agent.name}</strong>
                      </button>
                      <span className="badge">Agent</span>
                      {agentIssue && (
                        <span className="badge danger">
                          {agentIssue === "missing" ? "Required input" : "Invalid input"}
                        </span>
                      )}
                    </div>
                    {!agentExpanded && (
                      <span className="mixin-card-summary" title={agentSummaryText}>
                        {agentSummaryText}
                      </span>
                    )}
                  </div>
                  <div className="mixin-card-actions">
                    <span className="mixin-chevron-wrap" aria-hidden="true">
                      <Icon name="chevron-right" size={16} className="mixin-chevron" />
                    </span>
                  </div>
                </div>
                {agentExpanded && (
                  <div id={`${id}-agent-body`} className="mixin-card-body">
                    <div className="mixin-section">
                      <h3 className="mixin-section-title">Settings</h3>
                      <KitInputs
                        kit={agent}
                        values={values}
                        disabled={false}
                        showValidation={showInputValidation}
                        onChange={onArgumentChange}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {mixins.length > 0 ? (
              <ol
                ref={listRef}
                className={`mixin-stack ${drag ? "is-dragging" : ""}`}
                onClickCapture={(event) => {
                  if (!suppressClickRef.current) return;
                  suppressClickRef.current = false;
                  event.preventDefault();
                  event.stopPropagation();
                }}
              >
                {mixins.map((kit, index) => {
                  const key = mixinIdentity(kit);
                  const dropPosition: "before" | "after" | null =
                    drag && drag.slot !== drag.fromIndex && drag.slot !== drag.fromIndex + 1
                      ? drag.slot < drag.fromIndex && index === drag.slot
                        ? "before"
                        : drag.slot > drag.fromIndex + 1 && index === drag.slot - 1
                          ? "after"
                          : null
                      : null;
                  return (
                    <SelectedMixinCard
                      key={key}
                      kit={kit}
                      index={index}
                      total={mixins.length}
                      agent={agent}
                      compatible={compatible}
                      provider={providers.find((provider) => provider.id === kit.providerId)}
                      configured={configuredVersion(kit)}
                      versionState={providerVersionsState.getState(kit.providerId)}
                      onReloadVersions={providerVersionsState.reload}
                      values={values}
                      expanded={expandedKey === key}
                      dragging={drag?.fromIndex === index}
                      dropPosition={dropPosition}
                      onDragPointerDown={(event) => startRowDrag(index, event)}
                      onToggleExpand={() => toggleCard(key)}
                      onRemove={() => handleRemoveMixin(kit)}
                      onReplace={(next) => handleReplaceMixin(kit, next)}
                      onMove={(direction) => handleMoveMixin(index, index + direction)}
                      onArgumentChange={onArgumentChange}
                      showValidation={showInputValidation}
                    />
                  );
                })}
              </ol>
            ) : (
              agent.arguments.length === 0 && (
                <div className="tools-selected-empty">
                  <span className="avatar">
                    <Icon name="kit" size={20} />
                  </span>
                  <h3>No tools added yet</h3>
                  <p className="help">
                    Select tools from the catalog to include runtimes, CLIs, or network rules. Each
                    tool’s settings and version live inside its own card here.
                  </p>
                </div>
              )
            )}
          </div>
        </aside>
      </div>

      <div className="actionbar">
        <button type="button" className="btn wizard-back" onClick={onBack}>
          Back
        </button>
        {!inputValid && (
          <span className="tools-action-hint" role="status">
            {missingInputs
              ? "Complete required tool settings to continue."
              : "Fix the highlighted tool settings to continue."}
          </span>
        )}
        <button type="submit" className="btn primary">
          {!inputValid ? (missingInputs ? "Complete required inputs" : "Fix invalid inputs") : "Review template"}{" "}
          <Icon name="arrow" size={16} />
        </button>
      </div>
    </form>
  );
}
