import { useEffect, useId, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { Badge } from "../../../common/components/Badge";
import { Banner } from "../../../common/components/Banner";
import { Button } from "../../../common/components/Button";
import type { Provider } from "../../../domain/catalog";
import type { KitOption } from "../kit";
import { kitLabel, mixinIdentity, sameMixin } from "../kit";
import type { KitValidation } from "../hooks/useKitValidation";
import Icon from "../../../common/components/Icon";
import { OptionCard } from "../../../common/components/OptionCard";
import { SearchField } from "../../../common/components/SearchField";
import { SelectField } from "../../../common/components/SelectField";
import { KitInputs } from "./KitInputs";
import { useProviderVersions } from "./MixinVersionPicker";
import { SelectedMixinCard } from "./SelectedMixinCard";
import { ActionBar, Fieldset } from "../../../common/components/ActionBar";
import { cn } from "../../../common/lib/cn";

const AGENT_CARD_KEY = "__agent__";

const hasRequiredArguments = (kit: KitOption) =>
  kit.arguments.some((argument) => argument.required);

export function MixinStep({
  agent,
  validation,
  providers,
  compatible,
  matchingMixins,
  mixinGroups,
  mixins,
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
  validation: KitValidation;
  providers: Provider[];
  compatible: KitOption[];
  matchingMixins: KitOption[];
  mixinGroups: string[];
  mixins: KitOption[];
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
  const { inputValid, byKit, checking, failed, retry } = validation;
  const { issue: agentIssue, fields: agentFields } = byKit.get(agent)!;
  const firstInvalid =
    [agent, ...mixins].find((kit) => byKit.get(kit)?.issue === "missing") ??
    [agent, ...mixins].find((kit) => byKit.get(kit)?.issue);
  const firstInvalidKey =
    firstInvalid === agent ? AGENT_CARD_KEY : firstInvalid ? mixinIdentity(firstInvalid) : null;
  const [expandedKey, setExpandedKey] = useState<string | null>(firstInvalidKey);
  const [drag, setDrag] = useState<{ fromIndex: number; slot: number } | null>(null);
  const [reorderNotice, setReorderNotice] = useState("");
  // A failed continue reveals every input error, including pattern mismatches that otherwise wait for an edit.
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

  const agentValid = !agentIssue;
  const agentExpanded = expandedKey === AGENT_CARD_KEY;
  const hasExpandedCard =
    (agentExpanded && agent.arguments.length > 0) ||
    mixins.some((kit) => mixinIdentity(kit) === expandedKey && kit.arguments.length > 0);
  const agentConfigured = agentFields.filter((item) => item.value !== "");
  const agentSummaryText =
    agentIssue === "missing"
      ? "Complete required settings"
      : agentIssue === "invalid"
        ? `Check ${agentFields
            .filter((item) => item.issue === "invalid")
            .map((item) => item.argument.name)
            .join(", ")}`
        : agentConfigured.length > 0
          ? agentConfigured.map((item) => `${item.argument.name}: ${item.value}`).join(" · ")
          : `${agent.arguments.length} optional ${agent.arguments.length === 1 ? "setting" : "settings"}`;
  const missingInputs = firstInvalid && byKit.get(firstInvalid)?.issue === "missing";
  let actionLabel = "Choose MCP servers";
  if (failed) actionLabel = "Retry validation";
  else if (checking) actionLabel = "Checking inputs…";
  else if (missingInputs) actionLabel = "Complete required inputs";
  else if (firstInvalid) actionLabel = "Fix invalid inputs";

  const toggleCard = (key: string) => {
    setExpandedKey((previous) => (previous === key ? null : key));
  };

  const handleToggleMixin = (kit: KitOption, checked: boolean) => {
    const key = mixinIdentity(kit);
    onToggleMixin(kit, checked);
    if (checked) {
      // Minimize any open card whenever another tool is selected; only expand the newly added tool automatically when it has required settings.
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
        // Bias the threshold toward the direction of travel so dragging onto the center of an adjacent row always moves past it.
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
      const selectedIssue = selected && byKit.get(selected)?.issue;
      const argCount = current.arguments.length;
      const label = kitLabel(current, kit);
      return (
        <OptionCard
          variant="tool"
          type="checkbox"
          key={kit.id}
          checked={Boolean(selected)}
          disabled={duplicateName}
          onChange={(next) => handleToggleMixin(current, next)}
        >
          <span className="tool-option-body flex min-w-0 flex-1 flex-col gap-1">
            <span className="tool-option-head flex flex-wrap items-center gap-1.5 [&_strong]:font-display [&_strong]:text-label [&_strong]:font-semibold [&_strong]:[overflow-wrap:anywhere]">
              <strong>{label}</strong>
              {argCount > 0 && (
                <Badge >
                  {argCount} {argCount === 1 ? "setting" : "settings"}
                </Badge>
              )}
              {selectedIssue && (
                <Badge variant="danger">
                  {selectedIssue === "missing" ? "Required" : "Invalid"}
                </Badge>
              )}
            </span>
            {current.description && (
              <span className="help tool-option-desc m-0 block line-clamp-2 text-meta font-normal leading-[1.45] text-muted">
                {current.description}
              </span>
            )}
            {duplicateName && (
              <span className="help mt-1 block text-meta font-normal leading-[1.45] text-muted">
                Another tool with this name is already selected.
              </span>
            )}
          </span>
        </OptionCard>
      );
    });

  return (
    <form
      ref={formRef}
      className="panel catalog-panel tools-step flex min-h-0 flex-col"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (checking) return;
        if (failed) {
          retry();
        } else if (!inputValid) {
          setShowInputValidation(true);
          revealInvalidInputs();
        } else {
          onContinue();
        }
      }}
    >
      <div
        className={cn(
          "tools-workbench mb-md grid min-h-0 flex-1 gap-md transition-[grid-template-columns] duration-panel ease-out max-[899px]:flex-none max-[899px]:grid-cols-[minmax(0,1fr)] [@media(max-height:559px)]:flex-none [@media(max-height:559px)]:grid-cols-[minmax(0,1fr)]",
          hasExpandedCard
            ? "details-wide grid-cols-[minmax(0,1fr)_clamp(388px,41%,468px)]"
            : "grid-cols-[minmax(0,1fr)_clamp(284px,28%,324px)]",
        )}
      >
        <section
          className="tools-catalog-pane flex min-h-0 min-w-0 flex-col overflow-hidden rounded-none border-0 bg-transparent max-[899px]:max-h-none max-[899px]:overflow-visible [@media(max-height:559px)]:max-h-none [@media(max-height:559px)]:overflow-visible"
          aria-labelledby={`${id}-catalog-title`}
        >
          <div className="flex min-h-[46px] shrink-0 flex-wrap items-center gap-2 border-0 bg-transparent pb-2.5 pl-0.5 pr-1 pt-0.5">
            <h2
              id={`${id}-catalog-title`}
              className="m-0 whitespace-nowrap text-[15px] font-[650] tracking-[-0.1px]"
            >
              Available tools
            </h2>
            <Badge>
              {groups.length === allTools.length
                ? allTools.length
                : `${groups.length} / ${allTools.length}`}
            </Badge>
            <div className="ml-auto flex min-w-0 flex-[1_1_180px] items-center justify-end gap-2 [&_.search]:ml-0 [&_.search]:min-w-[140px] [&_.search]:flex-[0_1_220px] [&_.search]:px-2.5 [&_.search]:py-[5px] [&_.search_input]:w-full max-[899px]:flex-auto max-[899px]:flex-wrap [@media(max-height:559px)]:flex-auto [@media(max-height:559px)]:flex-wrap max-[520px]:basis-full max-[520px]:[&_.search]:flex-[1_1_auto]">
              {showProviderFilter && (
                <SelectField
                  id={`${id}-provider-filter`}
                  containerClassName="mb-0 shrink-0 gap-0 [&_.select-control]:h-[33px] [&_.selectfield]:max-w-[160px]"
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

          <div className="min-h-0 flex-1 overflow-y-auto pb-2.5 pl-0.5 pr-1 pt-0.5 max-[899px]:overflow-visible [@media(max-height:559px)]:overflow-visible">
            {groups.length > 0 ? (
              !showProviderFilter ? (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(236px,1fr))] items-stretch gap-sm max-[520px]:grid-cols-[minmax(0,1fr)]">
                  {renderCatalogItems(groups)}
                </div>
              ) : (
                mixinGroups.map((providerId) => {
                  const items = groups.filter((group) => group.providerId === providerId);
                  return (
                    items.length > 0 && (
                      <Fieldset
                        framed={false}
                        className="[&+&]:mt-3.5 [&>legend]:mb-1.5 [&>legend]:px-0.5 [&>legend]:text-meta [&>legend]:font-[650] [&>legend]:text-muted"
                        key={providerId}
                      >
                        <legend>{providerLabel(providerId)}</legend>
                        <div className="grid grid-cols-[repeat(auto-fill,minmax(236px,1fr))] items-stretch gap-sm max-[520px]:grid-cols-[minmax(0,1fr)]">
                          {renderCatalogItems(items)}
                        </div>
                      </Fieldset>
                    )
                  );
                })
              )
            ) : (
              <Banner variant="note" className="m-1">
                <p>
                  {compatible.length
                    ? "No tools match these filters."
                    : `No optional tools are available for ${agent.name}. You can continue without them.`}
                </p>
                {(search || (showProviderFilter && providerFilter)) && (
                  <Button
                    size="small"
                    onClick={() => {
                      onSearch("");
                      onProviderFilter("");
                    }}
                  >
                    Clear filters
                  </Button>
                )}
              </Banner>
            )}
          </div>
        </section>

        <aside
          className={cn(
            "tools-selected-pane flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-panel max-[899px]:order-[-1] max-[899px]:max-h-none max-[899px]:overflow-visible [@media(max-height:559px)]:order-[-1] [@media(max-height:559px)]:max-h-none [@media(max-height:559px)]:overflow-visible",
            hasExpandedCard ? "is-wide" : "is-compact",
          )}
          aria-labelledby={`${id}-selected-title`}
        >
          <div className="flex min-h-[46px] shrink-0 items-center gap-2 border-b border-line bg-surface px-3.5 py-2">
            <h2
              id={`${id}-selected-title`}
              className="m-0 whitespace-nowrap text-[15px] font-[650] tracking-[-0.1px]"
            >
              Selected tools
            </h2>
            <Badge variant="accent">{mixins.length}</Badge>
            {mixins.length > 1 && (
              <span className="ml-auto whitespace-nowrap text-meta text-muted">
                Drag to reorder
              </span>
            )}
          </div>

          <span className="sr-only" role="status" aria-live="polite">
            {reorderNotice}
          </span>

          <div className="min-h-0 flex-1 overflow-y-auto bg-surface-soft p-2.5 max-[899px]:overflow-visible [@media(max-height:559px)]:overflow-visible">
            {agent.arguments.length > 0 && (
              <div
                className={cn(
                  "mixin-card mb-sm min-w-0 overflow-hidden border bg-surface transition-[border-color,opacity,box-shadow] duration-hover ease-out",
                  agentExpanded
                    ? "expanded rounded-lg border-brand-border shadow-panel"
                    : "rounded-md border-line-strong",
                  !agentValid && "invalid border-red-border",
                )}
                data-mixin-card={AGENT_CARD_KEY}
              >
                <div
                  className={cn(
                    "mixin-card-head flex min-w-0 cursor-pointer items-start transition-colors duration-hover ease-out hover:bg-surface-soft",
                    hasExpandedCard ? "gap-2 py-2.5 pl-2 pr-2.5" : "gap-1.5 px-1.5 py-2",
                  )}
                  onClick={(event) => {
                    if ((event.target as Element | null)?.closest("button, select, input, a")) {
                      return;
                    }
                    toggleCard(AGENT_CARD_KEY);
                  }}
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="mixin-card-title-row flex min-w-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        className="mixin-card-toggle cursor-pointer rounded-sm border-0 bg-transparent p-0 text-left text-ink focus-visible:outline-[var(--focus-ring)] focus-visible:outline-offset-2 [&_strong]:font-display [&_strong]:text-[15px] [&_strong]:font-semibold [&_strong]:leading-[1.3] [&_strong]:[overflow-wrap:anywhere]"
                        aria-expanded={agentExpanded}
                        aria-controls={`${id}-agent-body`}
                        onClick={() => toggleCard(AGENT_CARD_KEY)}
                      >
                        <strong>{agent.name}</strong>
                      </button>
                      <Badge>Agent</Badge>
                      {agentIssue && (
                        <Badge variant="danger">
                          {agentIssue === "missing" ? "Required input" : "Invalid input"}
                        </Badge>
                      )}
                    </div>
                    {!agentExpanded && (
                      <span
                        className={cn(
                          "mixin-card-summary block max-w-full truncate text-[12px]",
                          !agentValid ? "font-medium text-red" : "text-muted",
                        )}
                        title={agentSummaryText}
                      >
                        {agentSummaryText}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <span className="grid h-[26px] w-5 place-items-center text-muted" aria-hidden="true">
                      <Icon
                        name="chevron-right"
                        size={16}
                        className={cn(
                          "shrink-0 transition-transform duration-hover ease-out",
                          agentExpanded && "rotate-90 text-brand-dark",
                        )}
                      />
                    </span>
                  </div>
                </div>
                {agentExpanded && (
                  <div id={`${id}-agent-body`} className="border-t border-line px-3.5 pb-3 pt-0">
                    <div className="mt-2.5">
                      <h3 className="mb-1.5 mt-0 text-[12px] font-[650] uppercase tracking-[0.04em] text-muted">
                        Settings
                      </h3>
                      <KitInputs
                        kit={agent}
                        fields={agentFields}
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
                className={cn(
                  "m-0 flex list-none flex-col gap-sm p-0",
                  drag && "select-none cursor-grabbing [&_*]:!cursor-grabbing",
                )}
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
                      inputs={byKit.get(kit)!}
                      expanded={expandedKey === key}
                      widePane={hasExpandedCard}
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
                <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-line-strong bg-surface px-3.5 py-6 text-center">
                  <span className="avatar mb-2.5 grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-dark">
                    <Icon name="kit" size={20} />
                  </span>
                  <h3 className="mb-1 mt-0 text-[15px]">No tools added yet</h3>
                  <p className="help m-0 max-w-[28ch] text-meta leading-[1.45] text-muted">
                    Select tools from the catalog to include runtimes, CLIs, or network rules. Each
                    tool’s settings and version live inside its own card here.
                  </p>
                </div>
              )
            )}
          </div>
        </aside>
      </div>

      <ActionBar>
        <Button className="wizard-back" onClick={onBack}>
          Back
        </Button>
        {failed && (
          <span
            className="text-meta font-medium text-red max-[899px]:hidden [@media(max-height:559px)]:hidden"
            role="alert"
          >
            Couldn’t check tool settings.
          </span>
        )}
        {firstInvalidKey && !failed && (
          <span
            className="text-meta font-medium text-red max-[899px]:hidden [@media(max-height:559px)]:hidden"
            role="status"
          >
            {missingInputs
              ? "Complete required tool settings to continue."
              : "Fix the highlighted tool settings to continue."}
          </span>
        )}
        <Button type="submit" variant="primary" disabled={checking}>
          {actionLabel} <Icon name="arrow" size={16} />
        </Button>
      </ActionBar>
    </form>
  );
}
