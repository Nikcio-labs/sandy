import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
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
import "./ReviewStep.css";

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
      className="panel catalog-panel review-step"
      noValidate
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSubmitAttempted(true);
        if (!canSubmit) return;
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        onSubmit(submitter?.getAttribute("value") === "launch");
      }}
    >
      <fieldset className="catalog-unframed" disabled={busy}>
        <legend className="sr-only">Template details</legend>

        <div className="review-env-strip" aria-label="Selected environment">
          <span className="review-env-label">Environment</span>
          <span className="badge accent">{agent.name}</span>
          {mixins.map((kit) => (
            <span className="badge" key={kit.id}>
              {kitLabel(kit)}
              {kit.reference ? ` ${kit.reference}` : ""}
            </span>
          ))}
        </div>

        <TextField
          id={`${id}-name`}
          containerClassName="review-name-field"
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
          feedbackClassName="review-field-error"
          onChange={(event) => onName(event.target.value)}
          onBlur={() => setNameTouched(true)}
          help={
            showNameError
              ? undefined
              : "Start with a letter or number; up to 128 letters, numbers, dots, underscores, or hyphens. Used as the default sandbox name."
          }
        />

        <section className="review-workspaces" aria-labelledby={`${id}-workspaces-title`}>
          <div className="review-section-head">
            <h2 id={`${id}-workspaces-title`}>Workspaces</h2>
            <span className={`badge ${workspaceCount > 0 ? "accent" : ""}`}>
              {workspaceCount === 0
                ? "None"
                : `${workspaceCount} ${workspaceCount === 1 ? "workspace" : "workspaces"}`}
            </span>
          </div>

          {!hasWorkspace && additionalWorkspaces.length === 0 ? (
            <div className="workspace-empty-card">
              <div className="workspace-empty-copy">
                <Icon name="folder" size={18} />
                <div>
                  <strong>No host workspace</strong>
                  <p className="help">
                    Files stay inside the sandbox and are removed when you delete it.
                  </p>
                </div>
              </div>
              <div className="workspace-empty-actions">
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    setMainTouched(false);
                    onAddMainWorkspace();
                  }}
                >
                  <Icon name="plus" size={14} /> Add main workspace
                </button>
                <button type="button" className="btn small" onClick={onAddAdditionalWorkspace}>
                  <Icon name="plus" size={14} /> Add additional workspace
                </button>
              </div>
            </div>
          ) : (
            <>
              {hasWorkspace && (
                <div className={`workspace-card ${showMainPathError ? "invalid" : ""}`}>
                  <div className="workspace-card-head">
                    <Icon name="folder" size={16} />
                    <strong>Main workspace</strong>
                    <span className="badge accent">Primary</span>
                    <button
                      type="button"
                      className="iconbtn workspace-remove"
                      aria-label="Remove main workspace"
                      onClick={onRemoveMainWorkspace}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                  <PathField
                    id={`${id}-workspace`}
                    label="Main workspace folder"
                    hideLabel
                    pathRowClassName="workspace-path-row"
                    value={workspace}
                    required
                    placeholder="Absolute folder path"
                    validate={validateWith(validateWorkspaceHostPath)}
                    showValidation={workspace.trim().length > 0 || mainTouched || submitAttempted}
                    feedbackClassName="review-field-error"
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
                  <div className="workspace-clone-row">
                    <CheckboxField
                      id={`${id}-workspace-clone`}
                      className="workspace-check"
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
                    className={`workspace-card ${showPathError || showTargetError ? "invalid" : ""}`}
                    key={mount.id}
                  >
                    <div className="workspace-card-head">
                      <Icon name="folder" size={15} />
                      <strong>Additional workspace {index + 1}</strong>
                      {mount.readOnly && <span className="badge">Read-only</span>}
                      <button
                        type="button"
                        className="iconbtn workspace-remove"
                        aria-label={`Remove additional workspace ${index + 1}`}
                        onClick={() => onRemoveAdditionalWorkspace(mount.id)}
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                    <PathField
                      id={`${id}-extra-path-${mount.id}`}
                      containerClassName="workspace-sub-field"
                      label={
                        <>
                          Host folder <span className="sr-only">(required)</span>
                        </>
                      }
                      pathRowClassName="workspace-path-row"
                      value={mount.path}
                      required
                      placeholder="Absolute folder path"
                      validate={validateWith(validateWorkspaceHostPath)}
                      showValidation={
                        mount.path.trim().length > 0 || extraTouched[mount.id] || submitAttempted
                      }
                      feedbackClassName="review-field-error"
                      onChange={(event) =>
                        onUpdateAdditionalWorkspace(mount.id, { path: event.target.value })
                      }
                      onBlur={() =>
                        setExtraTouched((previous) => ({ ...previous, [mount.id]: true }))
                      }
                      onBrowse={() => onBrowse({ additional: mount.id })}
                    />
                    <div className="workspace-extra-options">
                      <TextField
                        id={`${id}-extra-target-${mount.id}`}
                        containerClassName="workspace-sub-field"
                        label={
                          <>
                            Mount path in sandbox{" "}
                            <span className="help workspace-opt">(optional)</span>
                          </>
                        }
                        value={mount.target}
                        placeholder="Same as host path (e.g. /workspace/libs)"
                        validate={validateWith(validateAdditionalWorkspaceTarget, {
                          optional: true,
                        })}
                        showValidation={mount.target.trim().length > 0 || submitAttempted}
                        feedbackClassName="review-field-error"
                        onChange={(event) =>
                          onUpdateAdditionalWorkspace(mount.id, { target: event.target.value })
                        }
                      />
                      <CheckboxField
                        id={`${id}-extra-ro-${mount.id}`}
                        className="workspace-check workspace-ro-check"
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

              <div className="workspace-actions">
                {!hasWorkspace && (
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => {
                      setMainTouched(false);
                      onAddMainWorkspace();
                    }}
                  >
                    <Icon name="plus" size={14} /> Add main workspace
                  </button>
                )}
                <button type="button" className="btn small" onClick={onAddAdditionalWorkspace}>
                  <Icon name="plus" size={14} /> Add additional workspace
                </button>
              </div>
              {extraOnly && (
                <p className="review-field-error" role="alert">
                  Docker Sandboxes requires a main workspace for additional workspaces. Add a
                  main workspace, or remove the additional workspaces.
                </p>
              )}
            </>
          )}
        </section>

        <div className="actionbar">
          <button type="button" className="btn wizard-back" onClick={onBack}>
            Back
          </button>
          <button type="submit" name="action" value="save" className="btn" disabled={!canSubmit}>
            {editing ? "Update template" : "Save template"}
          </button>
          <button
            type="submit"
            name="action"
            value="launch"
            className="btn primary"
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
          </button>
        </div>
      </fieldset>

      {advancedOpen && (
        <div className="review-advanced-layer">
          <button
            type="button"
            className="review-advanced-backdrop"
            aria-label="Close advanced options"
            tabIndex={-1}
            onClick={() => onAdvancedOpenChange(false)}
          />
          <aside
            ref={drawerRef}
            id={advancedDrawerId}
            className="review-advanced-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-advanced-title`}
          >
            <div className="review-advanced-head">
              <h2 id={`${id}-advanced-title`}>Advanced options</h2>
              <button
                ref={drawerCloseRef}
                type="button"
                className="iconbtn"
                aria-label="Close advanced options"
                onClick={() => onAdvancedOpenChange(false)}
              >
                <Icon name="close" size={16} />
              </button>
            </div>
            {error && (
              <div ref={advancedErrorRef} className="review-advanced-error" tabIndex={-1}>
                <ErrorBanner title="We couldn’t complete that step.">
                  <p>{error}</p>
                </ErrorBanner>
              </div>
            )}
            <div ref={advancedBodyRef} className="review-advanced-body">
              {!editing && (
                <section className="review-advanced-section" aria-labelledby={`${id}-save-title`}>
                  <h3 id={`${id}-save-title`}>Save location</h3>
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
                    <button
                      type="button"
                      className="textbtn"
                      disabled={busy}
                      onClick={() => onSavePath("")}
                    >
                      Use Sandy’s storage
                    </button>
                  )}
                </section>
              )}

              <section className="review-advanced-section" aria-labelledby={`${id}-env-title`}>
                <h3 id={`${id}-env-title`}>Environment file</h3>
                <pre className="catalog-yaml" aria-label="Environment YAML preview" tabIndex={0}>
                  <code>{previewTemplate(request)}</code>
                </pre>
                <p className="help">The real file and final path appear after saving.</p>
              </section>

              <section className="review-advanced-section" aria-labelledby={`${id}-tech-title`}>
                <h3 id={`${id}-tech-title`}>Technical details</h3>
                <div className="review-advanced-meta">
                  <span className="badge">Kit format v{agent.schemaVersion}</span>
                  <span className="badge">Environment schema v1</span>
                </div>
                <ul className="catalog-reference-list" aria-label="Exact kit references">
                  {selectedKits.map((kit) => (
                    <li key={kit.id}>
                      <strong>{kit.name}</strong>
                      <code>{kit.source}</code>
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
