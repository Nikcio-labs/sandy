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
      className={[
        "mixin-card",
        isExpanded ? "expanded" : "",
        !valid ? "invalid" : "",
        total > 1 ? "draggable" : "",
        dragging ? "dragging" : "",
        dropPosition ? `drop-${dropPosition}` : "",
      ]
        .filter(Boolean)
        .join(" ")}
      data-mixin-card={mixinIdentity(kit)}
    >
      <div
        className={`mixin-card-head ${hasSettings ? "expandable" : ""}`}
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
            className="mixin-drag-handle"
            aria-label={`Reorder ${label}. Drag or press up and down arrows.`}
            title="Drag to reorder"
            onKeyDown={handleReorderKeyDown}
          >
            <Icon name="grip" size={14} />
          </button>
        )}
        <span className="mixin-order" aria-hidden="true">
          {index + 1}
        </span>

        <div className="mixin-card-main">
          <div className="mixin-card-title-row">
            {hasSettings ? (
              <button
                type="button"
                className="mixin-card-toggle"
                aria-expanded={isExpanded}
                aria-controls={bodyId}
                onClick={onToggleExpand}
              >
                <strong>{label}</strong>
              </button>
            ) : (
              <strong className="mixin-card-name" title={kit.description || undefined}>
                {label}
              </strong>
            )}

            {versionPicker.canChange ? (
              <span className="mixin-version-inline">
                <SelectField
                  className="mixin-version-select"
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
                {versionPicker.applying && (
                  <Spinner className="mixin-version-spinner"  />
                )}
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
            <span className="mixin-card-summary" title={summaryText}>
              {summaryText}
            </span>
          )}
        </div>

        <div className="mixin-card-actions">
          {hasSettings && (
            <span className="mixin-chevron-wrap" aria-hidden="true">
              <Icon name="chevron-right" size={16} className="mixin-chevron" />
            </span>
          )}
          <Button
            variant="icon" className="mixin-remove"
            aria-label={`Remove ${label}`}
            title={`Remove ${label}`}
            onClick={onRemove}
          >
            <Icon name="trash" size={16} />
          </Button>
        </div>
      </div>

      {versionPicker.configuredUpdate && (
        <div className="mixin-update">
          <span className="help">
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
        <Banner variant="inline-error" className="mixin-version-alert">
          <strong>Couldn’t change version.</strong> {versionPicker.switchError}
          <span> Keeping {version}.</span>
        </Banner>
      )}

      {versionPicker.loadError && (
        <Banner variant="inline-error" className="mixin-version-alert">
          <strong>Couldn’t load releases.</strong> {versionPicker.loadError}{" "}
          <Button variant="text" onClick={versionPicker.retryLoad}>
            Try again
          </Button>
        </Banner>
      )}

      {isExpanded && (
        <div id={bodyId} className="mixin-card-body">
          {kit.description && <p className="help mixin-card-desc">{kit.description}</p>}

          <div className="mixin-section">
            <h3 className="mixin-section-title">Settings</h3>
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
