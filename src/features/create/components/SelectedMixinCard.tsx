import { useId } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { Spinner } from "../../../common/components/Progress";
import { Badge } from "../../../common/components/Badge";
import { Banner } from "../../../common/components/Banner";
import { Button } from "../../../common/components/Button";
import type { Provider } from "../../../domain/catalog";
import type { KitInputState, KitOption } from "../kit";
import { kitLabel, mixinIdentity } from "../kit";
import Icon from "../../../common/components/Icon";
import { SelectField } from "../../../common/components/SelectField";
import { KitInputs } from "./KitInputs";
import type { ProviderVersionState } from "./MixinVersionPicker";
import { mixinVersionLabel, useMixinVersionSwitch } from "./MixinVersionPicker";
import { cn } from "../../../common/lib/cn";
import { HelpText } from "../../../common/components/ActionBar";

export function SelectedMixinCard({
  kit,
  index,
  total,
  agent,
  compatible,
  provider,
  configured,
  versionState,
  onReloadVersions,
  inputs,
  expanded,
  widePane = false,
  dragging,
  dropPosition,
  onDragPointerDown,
  onToggleExpand,
  onRemove,
  onReplace,
  onMove,
  onArgumentChange,
  showValidation,
}: {
  kit: KitOption;
  index: number;
  total: number;
  agent: KitOption;
  compatible: KitOption[];
  provider: Provider | undefined;
  configured: KitOption | null;
  versionState: ProviderVersionState;
  onReloadVersions: (provider: Provider, refresh?: boolean) => Promise<void>;
  inputs: KitInputState;
  expanded: boolean;
  widePane?: boolean;
  dragging: boolean;
  dropPosition: "before" | "after" | null;
  onDragPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  onToggleExpand: () => void;
  onRemove: () => void;
  onReplace: (next: KitOption) => void;
  onMove: (direction: -1 | 1) => void;
  onArgumentChange: (kitId: string, argument: string, value: string) => void;
  showValidation: boolean;
}) {
  const id = useId();
  const bodyId = `${id}-body`;
  const hasSettings = kit.arguments.length > 0;
  const isExpanded = hasSettings && expanded;
  const label = kitLabel(kit, configured);
  const version = mixinVersionLabel(kit, compatible);
  const { fields, issue } = inputs;
  const valid = !issue;
  const configuredValues = fields.filter((item) => item.value !== "");
  const issueNames = fields.filter((item) => item.issue === issue).map((item) => item.argument.name);
  const customizedCount = fields.filter((item) => item.value !== (item.argument.default ?? "")).length;

  const versionPicker = useMixinVersionSwitch({
    kit,
    agent,
    provider,
    configured,
    currentVersion: version,
    versionState,
    onReloadVersions,
    onReplace,
  });

  const summaryText =
    issue === "missing"
      ? `Missing ${issueNames.join(", ")}${
          configuredValues.length > 0
            ? ` · ${configuredValues.map((item) => `${item.argument.name}: ${item.value}`).join(" · ")}`
            : ""
        }`
      : issue === "invalid"
        ? `Check ${issueNames.join(", ")}`
        : fields.length === 0
          ? "No settings"
          : configuredValues.length > 0
            ? configuredValues.map((item) => `${item.argument.name}: ${item.value}`).join(" · ")
            : `${fields.length} optional ${fields.length === 1 ? "setting" : "settings"}`;

  const handleReorderKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowUp" && index > 0) {
      event.preventDefault();
      onMove(-1);
    } else if (event.key === "ArrowDown" && index < total - 1) {
      event.preventDefault();
      onMove(1);
    }
  };

  return (
    <li
      className={cn(
        "mixin-card min-w-0 overflow-hidden border bg-surface transition-[border-color,opacity,box-shadow] duration-hover ease-out",
        isExpanded
          ? "expanded rounded-lg border-brand-border shadow-panel"
          : "rounded-md border-line-strong",
        !valid && "invalid border-red-border",
        dragging && "border-dashed border-brand opacity-[0.52]",
        dropPosition === "before" &&
          "border-t-brand shadow-[0_-3px_0_0_var(--brand)]",
        dropPosition === "after" &&
          "border-b-brand shadow-[0_3px_0_0_var(--brand)]",
      )}
      data-mixin-card={mixinIdentity(kit)}
    >
      <div
        className={cn(
          "mixin-card-head flex min-w-0 items-start transition-colors duration-hover ease-out",
          widePane ? "gap-2 py-2.5 pl-2 pr-2.5" : "gap-1.5 px-1.5 py-2",
          total > 1 ? "cursor-grab touch-none" : hasSettings && "cursor-pointer",
          hasSettings && "hover:bg-surface-soft",
        )}
        onPointerDown={total > 1 ? onDragPointerDown : undefined}
        onClick={(event) => {
          if (!hasSettings) return;
          if ((event.target as Element | null)?.closest("button, select, input, textarea, a")) {
            return;
          }
          onToggleExpand();
        }}
      >
        {total > 1 && (
          <button
            type="button"
            className="mixin-drag-handle mt-0.5 grid h-[22px] w-[18px] shrink-0 cursor-grab place-items-center rounded-sm border-0 bg-transparent p-0 text-faint hover:bg-surface-sunken hover:text-ink focus-visible:outline-[var(--focus-ring)] focus-visible:outline-offset-[1px]"
            aria-label={`Reorder ${label}. Drag or press up and down arrows.`}
            title="Drag to reorder"
            onKeyDown={handleReorderKeyDown}
          >
            <Icon name="grip" size={14} />
          </button>
        )}
        <span
          className={cn(
            "mt-0.5 grid size-5 shrink-0 place-items-center rounded-pill text-[11px] font-bold tabular-nums",
            isExpanded ? "bg-brand-soft text-brand-dark" : "bg-surface-sunken text-muted",
          )}
          aria-hidden="true"
        >
          {index + 1}
        </span>

        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="mixin-card-title-row flex min-w-0 flex-wrap items-center gap-1.5">
            {hasSettings ? (
              <button
                type="button"
                className="mixin-card-toggle cursor-pointer rounded-sm border-0 bg-transparent p-0 text-left text-ink focus-visible:outline-[var(--focus-ring)] focus-visible:outline-offset-2 [&_strong]:font-display [&_strong]:text-[15px] [&_strong]:font-semibold [&_strong]:leading-[1.3] [&_strong]:[overflow-wrap:anywhere]"
                aria-expanded={isExpanded}
                aria-controls={bodyId}
                onClick={onToggleExpand}
              >
                <strong>{label}</strong>
              </button>
            ) : (
              <strong
                className="font-display text-[15px] font-semibold leading-[1.3] [overflow-wrap:anywhere]"
                title={kit.description || undefined}
              >
                {label}
              </strong>
            )}

            {versionPicker.canChange ? (
              <span className="inline-flex max-w-full items-center gap-1">
                <SelectField
                  className="mixin-version-select h-[22px] min-w-0 max-w-[132px] cursor-pointer rounded-sm border border-brand-border bg-brand-soft px-1.5 py-0 text-[12px] font-semibold leading-[1.3] text-brand-dark tabular-nums transition-[background-color,border-color] duration-hover ease-out hover:not-disabled:border-brand hover:not-disabled:bg-sky disabled:cursor-wait disabled:opacity-[0.65]"
                  aria-label={`${label} version`}
                  title={kit.source}
                  value={versionPicker.selectedValue}
                  disabled={versionPicker.applying}
                  onFocus={versionPicker.onInteract}
                  onPointerDown={versionPicker.onInteract}
                  onChange={(event) => void versionPicker.selectVersion(event.target.value)}
                >
                  {versionPicker.options.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </SelectField>
                {versionPicker.applying && <Spinner className="size-3" />}
              </span>
            ) : (
              <Badge variant="accent" title={kit.source}>
                {version}
              </Badge>
            )}

            {issue && (
              <Badge variant="danger">
                {issue === "missing" ? "Required input" : "Invalid input"}
              </Badge>
            )}
            {valid && !isExpanded && customizedCount > 0 && (
              <Badge variant="green">Customized</Badge>
            )}
          </div>

          {!isExpanded && (
            <span
              className={cn(
                "mixin-card-summary block max-w-full truncate text-[12px]",
                !valid ? "font-medium text-red" : "text-muted",
              )}
              title={summaryText}
            >
              {summaryText}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {hasSettings && (
            <span className="grid h-[26px] w-5 place-items-center text-muted" aria-hidden="true">
              <Icon
                name="chevron-right"
                size={16}
                className={cn(
                  "shrink-0 transition-transform duration-hover ease-out",
                  isExpanded && "rotate-90 text-brand-dark",
                )}
              />
            </span>
          )}
          <Button
            variant="icon"
            className="mixin-remove size-[26px] shrink-0 text-muted hover:bg-red-soft hover:text-red"
            aria-label={`Remove ${label}`}
            title={`Remove ${label}`}
            onClick={onRemove}
          >
            <Icon name="trash" size={16} />
          </Button>
        </div>
      </div>

      {versionPicker.configuredUpdate && (
        <div className="mixin-update mx-2 mb-2 mt-0 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[7px] bg-brand-faint px-[11px] py-2 text-meta [&_.help]:m-0 [&_.help]:text-brand-dark [&_.textbtn]:p-0 [&_.textbtn]:font-semibold">
          <span className="help m-0 block text-meta font-normal leading-relaxed text-brand-dark [overflow-wrap:anywhere]">
            Another release is configured ({mixinVersionLabel(versionPicker.configuredUpdate)}).
          </span>
          <Button
            variant="text"
            disabled={versionPicker.applying}
            onClick={() => onReplace(versionPicker.configuredUpdate!)}
          >
            Update to {mixinVersionLabel(versionPicker.configuredUpdate)}
          </Button>
        </div>
      )}

      {versionPicker.switchError && (
        <Banner variant="inline-error" className="mx-2 mb-2 mt-0">
          <strong>Couldn’t change version.</strong> {versionPicker.switchError}
          <span> Keeping {version}.</span>
        </Banner>
      )}

      {versionPicker.loadError && (
        <Banner variant="inline-error" className="mx-2 mb-2 mt-0">
          <strong>Couldn’t load releases.</strong> {versionPicker.loadError}{" "}
          <Button variant="text" onClick={versionPicker.retryLoad}>
            Try again
          </Button>
        </Banner>
      )}

      {isExpanded && (
        <div id={bodyId} className="border-t border-line px-3.5 pb-3 pt-0">
          {kit.description && (
            <HelpText className="mb-0 mt-2.5 text-meta leading-[1.45]">{kit.description}</HelpText>
          )}

          <div className="mt-2.5">
            <h3 className="mb-1.5 mt-0 text-[12px] font-[650] uppercase tracking-[0.04em] text-muted">
              Settings
            </h3>
            <KitInputs
              kit={kit}
              fields={fields}
              disabled={false}
              showValidation={showValidation}
              onChange={onArgumentChange}
            />
          </div>
        </div>
      )}
    </li>
  );
}
