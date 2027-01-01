import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import { Badge } from "../../../common/components/Badge";
import { Button } from "../../../common/components/Button";
import type { AdditionalWorkspaceDraft, KitOption } from "../kit";
import {
  kitLabel,
  previewTemplate,
  validateAdditionalWorkspaceTarget,
  validateTemplateName,
  validateTemplateSavePath,
  validateWorkspaceHostPath,
} from "../kit";
import type { SaveTemplateRequest } from "../../../domain/templates";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import InfoTip from "../../../common/components/InfoTip";
import { CheckboxField } from "../../../common/components/CheckboxField";
import { PathField } from "../../../common/components/PathField";
import { TextField } from "../../../common/components/TextField";
import { validateWith } from "../../../common/lib/validation";
import { ActionBar, Fieldset, HelpText } from "../../../common/components/ActionBar";
import { cn } from "../../../common/lib/cn";

const CLONE_MODE_TIP =
  "Clone mode copies your workspace into the sandbox so edits stay isolated from your local folder.";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

export function ReviewStep({
  agent,
  mixins,
  selectedKits,
  name,
  onName,
  hasWorkspace,
  workspace,
  workspaceClone,
  onAddMainWorkspace,
  onRemoveMainWorkspace,
  onWorkspace,
  onWorkspaceClone,
  additionalWorkspaces,
  onAddAdditionalWorkspace,
  onUpdateAdditionalWorkspace,
  onRemoveAdditionalWorkspace,
  savePath,
  onSavePath,
  editing,
  busy,
  request,
  error,
  advancedOpen,
  advancedDrawerId,
  advancedButtonRef,
  onAdvancedOpenChange,
  onSubmit,
  onBrowse,
  onBack,
}: {
  agent: KitOption;
  mixins: KitOption[];
  selectedKits: KitOption[];
  name: string;
  onName: (value: string) => void;
  hasWorkspace: boolean;
  workspace: string;
  workspaceClone: boolean;
  onAddMainWorkspace: () => void;
  onRemoveMainWorkspace: () => void;
  onWorkspace: (value: string) => void;
  onWorkspaceClone: (value: boolean) => void;
  additionalWorkspaces: AdditionalWorkspaceDraft[];
  onAddAdditionalWorkspace: () => void;
  onUpdateAdditionalWorkspace: (
    id: string,
    patch: Partial<Omit<AdditionalWorkspaceDraft, "id">>,
  ) => void;
  onRemoveAdditionalWorkspace: (id: string) => void;
  savePath: string;
  onSavePath: (value: string) => void;
  /** Editing overwrites the saved file in place; no save location is offered. */
  editing: boolean;
  busy: boolean;
  request: SaveTemplateRequest;
  error: string | null;
  advancedOpen: boolean;
  advancedDrawerId: string;
  advancedButtonRef: RefObject<HTMLButtonElement | null>;
  onAdvancedOpenChange: (open: boolean) => void;
  onSubmit: (launch: boolean) => void;
  onBrowse: (target: "workspace" | "path" | { additional: string }) => void;
  onBack: () => void;
}) {
  const id = useId();
  const [nameTouched, setNameTouched] = useState(false);
  const [mainTouched, setMainTouched] = useState(false);
  const [extraTouched, setExtraTouched] = useState<Record<string, boolean>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const drawerRef = useRef<HTMLElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const advancedErrorRef = useRef<HTMLDivElement>(null);
  const advancedBodyRef = useRef<HTMLDivElement>(null);
  const lastInsideFocus = useRef<HTMLElement | null>(null);
  const previousAdvancedError = useRef<string | null>(error);
  const wasAdvancedOpen = useRef(false);

  useEffect(() => {
    if (advancedOpen) {
      drawerCloseRef.current?.focus();
    } else if (wasAdvancedOpen.current) {
      advancedButtonRef.current?.focus();
    }
    wasAdvancedOpen.current = advancedOpen;
  }, [advancedOpen, advancedButtonRef]);

  useEffect(() => {
    if (!advancedOpen) return;
    // Programmatic focus changes must not move focus out of the aria-modal dialog while it is open.
    const onFocusIn = (event: FocusEvent) => {
      const drawer = drawerRef.current;
      if (!drawer) return;
      const target = event.target;
      if (target instanceof Node && drawer.contains(target)) {
        lastInsideFocus.current = target instanceof HTMLElement ? target : null;
        return;
      }
      const previous = lastInsideFocus.current;
      const fallback =
        previous && previous.isConnected && !previous.matches(":disabled")
          ? previous
          : drawerCloseRef.current;
      fallback?.focus({ preventScroll: true });
    };
    window.addEventListener("focusin", onFocusIn, true);
    return () => window.removeEventListener("focusin", onFocusIn, true);
  }, [advancedOpen]);

  useEffect(() => {
    if (!advancedOpen) {
      previousAdvancedError.current = error;
      return;
    }
    if (error && error !== previousAdvancedError.current) {
      // Keep focus inside the modal even if the control that raised the error was disabled or unmounted.
      advancedErrorRef.current?.focus({ preventScroll: true });
      // The banner shrinks the body and browser scroll anchoring can scroll the body away from its heading; show the top of the form again.
      if (advancedBodyRef.current) advancedBodyRef.current.scrollTop = 0;
    }
    previousAdvancedError.current = error;
  }, [advancedOpen, error]);

  useEffect(() => {
    if (!advancedOpen) return;
    // The drawer covers the pane, so keyboard focus stays inside it until it closes instead of walking into the form behind the backdrop.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onAdvancedOpenChange(false);
        return;
      }
      if (event.key !== "Tab") return;
      const drawer = drawerRef.current;
      if (!drawer) return;
      const items = [...drawer.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
        (item) => item.offsetParent !== null,
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const inside = active instanceof HTMLElement && drawer.contains(active);
      if (event.shiftKey && (!inside || active === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || active === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [advancedOpen, onAdvancedOpenChange]);

  const nameError = validateTemplateName(name);
  // Show errors live as soon as the user types anything invalid, or after blur/submit when empty.
  const showNameError = nameError !== null && (name.length > 0 || nameTouched || submitAttempted);
  const nameValid = nameError === null;

  const mainPathError = hasWorkspace ? validateWorkspaceHostPath(workspace) : null;
  const showMainPathError =
    mainPathError !== null && (workspace.trim().length > 0 || mainTouched || submitAttempted);

  const additionalValid = additionalWorkspaces.every(
    (mount) =>
      validateWorkspaceHostPath(mount.path) === null &&
      validateAdditionalWorkspaceTarget(mount.target) === null,
  );

  // sbx rejects additional workspaces without a main workspace. Do not drop them automatically: the user either adds a main workspace or removes them.
  const extraOnly = !hasWorkspace && additionalWorkspaces.length > 0;
  const savePathError = editing ? null : validateTemplateSavePath(savePath);

  const canSubmit = nameValid && !mainPathError && additionalValid && !extraOnly && !savePathError;

  const workspaceCount = (hasWorkspace ? 1 : 0) + additionalWorkspaces.length;

  return (
    <form
      className="panel catalog-panel review-step flex flex-col gap-0"
      noValidate
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSubmitAttempted(true);
        if (!canSubmit) return;
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        onSubmit(submitter?.getAttribute("value") === "launch");
      }}
    >
      <Fieldset framed={false} className="gap-0" disabled={busy}>
        <legend className="sr-only">Template details</legend>

        <div
          className="mb-[18px] mt-0 flex max-w-[760px] flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg border border-line bg-surface px-3 py-2.5 shadow-panel"
          aria-label="Selected environment"
        >
          <span className="mr-0.5 text-meta font-[650] text-muted">Environment</span>
          <Badge variant="accent">{agent.name}</Badge>
          {mixins.map((kit) => (
            <Badge key={kit.id}>
              {kitLabel(kit)}
              {kit.reference ? ` ${kit.reference}` : ""}
            </Badge>
          ))}
        </div>

        <TextField
          id={`${id}-name`}
          containerClassName="mb-5 max-w-[760px]"
          label={
            <>
              Template name <span className="sr-only">(required)</span>
            </>
          }
          value={name}
          required
          maxLength={128}
          placeholder="Template name"
          autoComplete="off"
          spellCheck={false}
          validate={validateWith(validateTemplateName)}
          showValidation={name.length > 0 || nameTouched || submitAttempted}
          feedbackClassName="review-field-error mt-0.5 text-meta font-medium leading-[1.4] text-red"
          onChange={(event) => onName(event.target.value)}
          onBlur={() => setNameTouched(true)}
          help={
            showNameError
              ? undefined
              : "Start with a letter or number; up to 128 letters, numbers, dots, underscores, or hyphens. Used as the default sandbox name."
          }
        />

        <section
          className="mb-6 flex max-w-[760px] flex-col gap-2.5"
          aria-labelledby={`${id}-workspaces-title`}
        >
          <div className="flex items-center gap-2">
            <h2
              id={`${id}-workspaces-title`}
              className="m-0 text-[15px] font-[650] tracking-[-0.1px]"
            >
              Workspaces
            </h2>
            <Badge variant={workspaceCount > 0 ? "accent" : "neutral"}>
              {workspaceCount === 0
                ? "None"
                : `${workspaceCount} ${workspaceCount === 1 ? "workspace" : "workspaces"}`}
            </Badge>
          </div>

          {!hasWorkspace && additionalWorkspaces.length === 0 ? (
            <div className="workspace-empty-card flex flex-wrap items-center justify-between gap-3.5 rounded-lg border border-dashed border-line-strong bg-surface px-3.5 py-[13px]">
              <div className="flex min-w-0 flex-[1_1_220px] items-center gap-3 [&_svg]:shrink-0 [&_svg]:text-muted">
                <Icon name="folder" size={18} />
                <div>
                  <strong className="block text-body-sm font-semibold">No host workspace</strong>
                  <HelpText className="mb-0 mt-0.5 text-meta">
                    Files stay inside the sandbox and are removed when you delete it.
                  </HelpText>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="small"
                  onClick={() => {
                    setMainTouched(false);
                    onAddMainWorkspace();
                  }}
                >
                  <Icon name="plus" size={14} /> Add main workspace
                </Button>
                <Button size="small" onClick={onAddAdditionalWorkspace}>
                  <Icon name="plus" size={14} /> Add additional workspace
                </Button>
              </div>
            </div>
          ) : (
            <>
              {hasWorkspace && (
                <div
                  className={cn(
                    "flex flex-col gap-2 rounded-lg border bg-surface px-3.5 py-3 shadow-panel [&_.field]:mb-0 [&_.help]:m-0 [&_.help]:text-meta [&_input[aria-invalid=true]]:border-red [&_input[aria-invalid=true]]:bg-red-soft",
                    showMainPathError ? "border-red-border" : "border-line",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-sm [&_svg]:shrink-0 [&_svg]:text-brand-dark">
                    <Icon name="folder" size={16} />
                    <strong className="text-body-sm font-[650]">Main workspace</strong>
                    <Badge variant="accent">Primary</Badge>
                    <Button
                      variant="icon"
                      className="ml-auto size-7 text-muted hover:not-disabled:bg-red-soft hover:not-disabled:text-red"
                      aria-label="Remove main workspace"
                      onClick={onRemoveMainWorkspace}
                    >
                      <Icon name="trash" size={15} />
                    </Button>
                  </div>
                  <PathField
                    id={`${id}-workspace`}
                    label="Main workspace folder"
                    hideLabel
                    pathRowClassName="mt-0"
                    value={workspace}
                    required
                    placeholder="Absolute folder path"
                    validate={validateWith(validateWorkspaceHostPath)}
                    showValidation={workspace.trim().length > 0 || mainTouched || submitAttempted}
                    feedbackClassName="review-field-error mt-0.5 text-meta font-medium leading-[1.4] text-red"
                    onChange={(event) => onWorkspace(event.target.value)}
                    onBlur={() => setMainTouched(true)}
                    onBrowse={() => onBrowse("workspace")}
                    help={
                      showMainPathError
                        ? undefined
                        : workspaceClone
                          ? "Clone mode is on: sandbox edits stay isolated from this folder."
                          : "Edits in the sandbox also change files in this folder."
                    }
                  />
                  <div className="workspace-clone-row mt-0.5 inline-flex items-center gap-1.5 self-start">
                    <CheckboxField
                      id={`${id}-workspace-clone`}
                      className="mt-0 min-h-[28px]"
                      checked={workspaceClone}
                      onChange={(event) => onWorkspaceClone(event.target.checked)}
                      label={<span>Clone mode</span>}
                    />
                    <InfoTip label={CLONE_MODE_TIP} />
                  </div>
                </div>
              )}

              {additionalWorkspaces.map((mount, index) => {
                const pathError = validateWorkspaceHostPath(mount.path);
                const showPathError =
                  pathError !== null &&
                  (mount.path.trim().length > 0 || extraTouched[mount.id] || submitAttempted);
                const targetError = validateAdditionalWorkspaceTarget(mount.target);
                const showTargetError = targetError !== null;
                return (
                  <div
                    className={cn(
                      "flex flex-col gap-2 rounded-lg border bg-surface px-3.5 py-3 shadow-panel [&_.field]:mb-0 [&_.help]:m-0 [&_.help]:text-meta [&_input[aria-invalid=true]]:border-red [&_input[aria-invalid=true]]:bg-red-soft",
                      showPathError || showTargetError ? "border-red-border" : "border-line",
                    )}
                    key={mount.id}
                  >
                    <div className="flex min-w-0 items-center gap-sm [&_svg]:shrink-0 [&_svg]:text-brand-dark">
                      <Icon name="folder" size={15} />
                      <strong className="text-body-sm font-[650]">
                        Additional workspace {index + 1}
                      </strong>
                      {mount.readOnly && <Badge>Read-only</Badge>}
                      <Button
                        variant="icon"
                        className="ml-auto size-7 text-muted hover:not-disabled:bg-red-soft hover:not-disabled:text-red"
                        aria-label={`Remove additional workspace ${index + 1}`}
                        onClick={() => onRemoveAdditionalWorkspace(mount.id)}
                      >
                        <Icon name="trash" size={15} />
                      </Button>
                    </div>
                    <PathField
                      id={`${id}-extra-path-${mount.id}`}
                      containerClassName="mb-0 gap-1.5 text-[13px] [&_input]:px-2.5 [&_input]:py-[7px] [&_input]:text-[13px]"
                      label={
                        <>
                          Host folder <span className="sr-only">(required)</span>
                        </>
                      }
                      pathRowClassName="mt-0"
                      value={mount.path}
                      required
                      placeholder="Absolute folder path"
                      validate={validateWith(validateWorkspaceHostPath)}
                      showValidation={
                        mount.path.trim().length > 0 || extraTouched[mount.id] || submitAttempted
                      }
                      feedbackClassName="review-field-error mt-0.5 text-meta font-medium leading-[1.4] text-red"
                      onChange={(event) =>
                        onUpdateAdditionalWorkspace(mount.id, { path: event.target.value })
                      }
                      onBlur={() =>
                        setExtraTouched((previous) => ({ ...previous, [mount.id]: true }))
                      }
                      onBrowse={() => onBrowse({ additional: mount.id })}
                    />
                    <div className="flex flex-wrap items-end gap-3">
                      <TextField
                        id={`${id}-extra-target-${mount.id}`}
                        containerClassName="mb-0 flex-[1_1_240px] gap-1.5 text-[13px] [&_input]:px-2.5 [&_input]:py-[7px] [&_input]:text-[13px]"
                        label={
                          <>
                            Mount path in sandbox{" "}
                            <span className="help inline text-meta font-normal text-muted">
                              (optional)
                            </span>
                          </>
                        }
                        value={mount.target}
                        placeholder="Same as host path (e.g. /workspace/libs)"
                        validate={validateWith(validateAdditionalWorkspaceTarget, {
                          optional: true,
                        })}
                        showValidation={mount.target.trim().length > 0 || submitAttempted}
                        feedbackClassName="review-field-error mt-0.5 text-meta font-medium leading-[1.4] text-red"
                        onChange={(event) =>
                          onUpdateAdditionalWorkspace(mount.id, { target: event.target.value })
                        }
                      />
                      <CheckboxField
                        id={`${id}-extra-ro-${mount.id}`}
                        className="mt-0 min-h-9 shrink-0"
                        checked={mount.readOnly}
                        onChange={(event) =>
                          onUpdateAdditionalWorkspace(mount.id, {
                            readOnly: event.target.checked,
                          })
                        }
                        label={<span>Read-only</span>}
                      />
                    </div>
                  </div>
                );
              })}

              <div className="flex flex-wrap items-center gap-2">
                {!hasWorkspace && (
                  <Button
                    size="small"
                    onClick={() => {
                      setMainTouched(false);
                      onAddMainWorkspace();
                    }}
                  >
                    <Icon name="plus" size={14} /> Add main workspace
                  </Button>
                )}
                <Button size="small" onClick={onAddAdditionalWorkspace}>
                  <Icon name="plus" size={14} /> Add additional workspace
                </Button>
              </div>
              {extraOnly && (
                <p
                  className="review-field-error mt-0.5 text-meta font-medium leading-[1.4] text-red"
                  role="alert"
                >
                  Docker Sandboxes requires a main workspace for additional workspaces. Add a
                  main workspace, or remove the additional workspaces.
                </p>
              )}
            </>
          )}
        </section>

        <ActionBar>
          <Button className="wizard-back" onClick={onBack}>
            Back
          </Button>
          <Button type="submit" name="action" value="save" disabled={!canSubmit}>
            {editing ? "Update template" : "Save template"}
          </Button>
          <Button
            type="submit"
            name="action"
            value="launch"
            variant="primary"
            disabled={!canSubmit}
          >
            {busy
              ? editing
                ? "Updating template…"
                : "Saving template…"
              : editing
                ? "Update & launch"
                : "Save & launch"}{" "}
            <Icon name="arrow" size={16} />
          </Button>
        </ActionBar>
      </Fieldset>

      {advancedOpen && (
        <div className="pointer-events-auto absolute inset-0 z-20 flex justify-end">
          <button
            type="button"
            className="absolute inset-0 cursor-default border-0 bg-[rgba(31,27,22,0.22)] p-0 animate-[template-fade-in_var(--hover)_var(--out)] motion-reduce:animate-none"
            aria-label="Close advanced options"
            tabIndex={-1}
            onClick={() => onAdvancedOpenChange(false)}
          />
          <aside
            ref={drawerRef}
            id={advancedDrawerId}
            className="review-advanced-drawer relative z-[1] flex h-full w-[min(460px,100%)] flex-col border-l border-line-strong bg-paper shadow-[-12px_0_32px_rgba(24,21,18,0.14)] animate-[review-drawer-in_var(--panel)_var(--enter)] motion-reduce:animate-none max-compact:w-full max-compact:border-l-0"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-advanced-title`}
          >
            <div className="flex shrink-0 items-center justify-between gap-2.5 border-b border-line bg-paper py-3 pl-[18px] pr-3.5">
              <h2
                id={`${id}-advanced-title`}
                className="m-0 text-[16px] font-[650] tracking-[-0.15px]"
              >
                Advanced options
              </h2>
              <Button
                ref={drawerCloseRef}
                variant="icon"
                aria-label="Close advanced options"
                onClick={() => onAdvancedOpenChange(false)}
              >
                <Icon name="close" size={16} />
              </Button>
            </div>
            {error && (
              <div
                ref={advancedErrorRef}
                className="shrink-0 bg-paper px-[18px] pb-[var(--wizard-pad-y,16px)] pt-3 focus:outline-none [&_.banner]:mb-0"
                tabIndex={-1}
              >
                <ErrorBanner title="We couldn’t complete that step.">
                  <p>{error}</p>
                </ErrorBanner>
              </div>
            )}
            <div
              ref={advancedBodyRef}
              className={cn(
                "review-advanced-body flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-[18px] pb-5",
                error ? "pt-0" : "pt-4",
              )}
            >
              {!editing && (
                <section
                  className="review-advanced-section flex flex-col gap-2 rounded-lg border border-line bg-surface p-3.5 shadow-panel [&_.field]:mb-1.5 [&_.help]:m-0 [&_.help]:text-meta [&_.path-row]:mt-0"
                  aria-labelledby={`${id}-save-title`}
                >
                  <h3 id={`${id}-save-title`} className="m-0 text-body-sm font-[650]">
                    Save location
                  </h3>
                  <PathField
                    id={`${id}-path`}
                    label="Template file path (optional)"
                    hideLabel
                    value={savePath}
                    disabled={busy}
                    placeholder="Sandy’s default location"
                    validate={validateWith(validateTemplateSavePath, { optional: true })}
                    onChange={(event) => onSavePath(event.target.value)}
                    onKeyDown={(event) => {
                      // The drawer lives inside the review form; Enter here must not trigger Save template behind the backdrop.
                      if (event.key === "Enter") event.preventDefault();
                    }}
                    onBrowse={() => onBrowse("path")}
                    browseLabel="Choose file…"
                    browseDisabled={busy}
                    help="Leave blank to let Sandy store it in its template library, outside any workspace."
                  />
                  {savePath && (
                    <Button
                      variant="text"
                      disabled={busy}
                      onClick={() => onSavePath("")}
                    >
                      Use Sandy’s storage
                    </Button>
                  )}
                </section>
              )}

              <section
                className="review-advanced-section flex flex-col gap-2 rounded-lg border border-line bg-surface p-3.5 shadow-panel [&_.field]:mb-1.5 [&_.help]:m-0 [&_.help]:text-meta [&_.path-row]:mt-0"
                aria-labelledby={`${id}-env-title`}
              >
                <h3 id={`${id}-env-title`} className="m-0 text-body-sm font-[650]">
                  Environment file
                </h3>
                <pre
                  className="m-0 max-h-[260px] whitespace-pre-wrap bg-surface-soft px-3.5 py-3 text-[12.5px] leading-[1.65] [overflow-wrap:anywhere] [tab-size:2]"
                  aria-label="Environment YAML preview"
                  tabIndex={0}
                >
                  <code>{previewTemplate(request)}</code>
                </pre>
                <HelpText>The real file and final path appear after saving.</HelpText>
              </section>

              <section
                className="review-advanced-section flex flex-col gap-2 rounded-lg border border-line bg-surface p-3.5 shadow-panel [&_.field]:mb-1.5 [&_.help]:m-0 [&_.help]:text-meta [&_.path-row]:mt-0"
                aria-labelledby={`${id}-tech-title`}
              >
                <h3 id={`${id}-tech-title`} className="m-0 text-body-sm font-[650]">
                  Technical details
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge>Kit format v{agent.schemaVersion}</Badge>
                  <Badge>Environment schema v1</Badge>
                </div>
                <ul
                  className="m-0 list-none p-0"
                  aria-label="Exact kit references"
                >
                  {selectedKits.map((kit) => (
                    <li
                      key={kit.id}
                      className="mt-1.5 rounded-lg border border-line bg-surface-soft px-[11px] py-[9px] text-[13px] [overflow-wrap:anywhere] first:mt-0"
                    >
                      <strong>{kit.name}</strong>
                      <code className="mt-1 block text-[12px] text-muted">{kit.source}</code>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </aside>
        </div>
      )}
    </form>
  );
}
