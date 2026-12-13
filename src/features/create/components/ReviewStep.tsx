import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { AdditionalWorkspaceDraft, KitOption } from "../kit";
import {
  kitLabel,
  previewTemplate,
  validateAdditionalWorkspaceTarget,
  validateTemplateName,
  validateWorkspaceHostPath,
} from "../kit";
import type { SaveTemplateRequest } from "../../../domain/templates";
import Icon from "../../../common/components/Icon";
import InfoTip from "../../../common/components/InfoTip";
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
  onSubmit: (launch: boolean) => void;
  onBrowse: (target: "workspace" | "path" | { additional: string }) => void;
  onBack: () => void;
}) {
  const id = useId();
  const [nameTouched, setNameTouched] = useState(false);
  const [mainTouched, setMainTouched] = useState(false);
  const [extraTouched, setExtraTouched] = useState<Record<string, boolean>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const advancedButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const wasAdvancedOpen = useRef(false);

  useEffect(() => {
    if (advancedOpen) {
      drawerCloseRef.current?.focus();
    } else if (wasAdvancedOpen.current) {
      advancedButtonRef.current?.focus();
    }
    wasAdvancedOpen.current = advancedOpen;
  }, [advancedOpen]);

  useEffect(() => {
    if (!advancedOpen) return;
    // The drawer covers the pane, so keyboard focus stays inside it until it
    // closes instead of walking into the form behind the backdrop.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setAdvancedOpen(false);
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
  }, [advancedOpen]);

  const nameError = validateTemplateName(name);
  // Show errors live as soon as the user types anything invalid, or after blur/submit when empty.
  const showNameError =
    nameError !== null && (name.length > 0 || nameTouched || submitAttempted);
  const nameValid = nameError === null;

  const mainPathError = hasWorkspace ? validateWorkspaceHostPath(workspace) : null;
  const showMainPathError =
    mainPathError !== null && (workspace.trim().length > 0 || mainTouched || submitAttempted);

  const additionalValid = additionalWorkspaces.every(
    (mount) =>
      validateWorkspaceHostPath(mount.path) === null &&
      validateAdditionalWorkspaceTarget(mount.target) === null,
  );

  const canSubmit = nameValid && !mainPathError && additionalValid;

  const workspaceCount = (hasWorkspace ? 1 : 0) + additionalWorkspaces.length;
  const hasCustomSavePath = !editing && Boolean(savePath.trim());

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
      <div className="review-head">
        <div className="review-head-copy">
          <h2>Review template</h2>
          <p className="help intro">
            {editing
              ? "Update the template name or workspaces. Changes rewrite the existing file."
              : "Name your template and optionally attach workspaces."}
          </p>
        </div>
        <button
          ref={advancedButtonRef}
          type="button"
          className="btn small review-advanced-btn"
          aria-expanded={advancedOpen}
          aria-controls={`${id}-advanced-sidebar`}
          disabled={busy}
          onClick={() => setAdvancedOpen((open) => !open)}
        >
          <Icon name="settings" size={14} />
          <span>Advanced</span>
          {hasCustomSavePath && (
            <span
              className="review-advanced-dot"
              role="img"
              aria-label="Custom save location set"
            />
          )}
        </button>
      </div>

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

        <label className="field review-name-field" htmlFor={`${id}-name`}>
          <span>
            Template name <span className="sr-only">(required)</span>
          </span>
          <span className="review-input-wrap">
            <input
              id={`${id}-name`}
              className={nameValid ? "is-valid" : undefined}
              value={name}
              required
              maxLength={128}
              placeholder="Template name"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={showNameError ? "true" : undefined}
              aria-describedby={`${id}-name-feedback`}
              onChange={(event) => onName(event.target.value)}
              onBlur={() => setNameTouched(true)}
            />
            {nameValid && (
              <span className="review-input-status valid" aria-hidden="true">
                <Icon name="check" size={15} />
              </span>
            )}
            {showNameError && (
              <span className="review-input-status invalid" aria-hidden="true">
                <Icon name="close" size={14} />
              </span>
            )}
          </span>
          {showNameError ? (
            <span id={`${id}-name-feedback`} className="review-field-error" role="alert">
              {nameError}
            </span>
          ) : (
            <span id={`${id}-name-feedback`} className="help">
              Start with a letter or number; up to 128 letters, numbers, dots, underscores, or
              hyphens. Used as the default sandbox name.
            </span>
          )}
        </label>

        <section className="review-workspaces" aria-labelledby={`${id}-workspaces-title`}>
          <div className="review-section-head">
            <h3 id={`${id}-workspaces-title`}>Workspaces</h3>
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
                <button
                  type="button"
                  className="btn small"
                  onClick={onAddAdditionalWorkspace}
                >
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
                  <label className="sr-only" htmlFor={`${id}-workspace`}>
                    Main workspace folder
                  </label>
                  <div className="path-row workspace-path-row">
                    <input
                      id={`${id}-workspace`}
                      value={workspace}
                      required
                      placeholder="Absolute folder path"
                      aria-invalid={showMainPathError ? "true" : undefined}
                      aria-describedby={`${id}-workspace-feedback`}
                      onChange={(event) => onWorkspace(event.target.value)}
                      onBlur={() => setMainTouched(true)}
                    />
                    <button type="button" className="btn" onClick={() => onBrowse("workspace")}>
                      Browse…
                    </button>
                  </div>
                  {showMainPathError ? (
                    <p
                      id={`${id}-workspace-feedback`}
                      className="review-field-error"
                      role="alert"
                    >
                      {mainPathError}
                    </p>
                  ) : (
                    <p className="help" id={`${id}-workspace-feedback`}>
                      {workspaceClone
                        ? "Clone mode is on: sandbox edits stay isolated from this folder."
                        : "Edits in the sandbox also change files in this folder."}
                    </p>
                  )}
                  <div className="workspace-clone-row">
                    <label className="check workspace-check" htmlFor={`${id}-workspace-clone`}>
                      <input
                        id={`${id}-workspace-clone`}
                        type="checkbox"
                        checked={workspaceClone}
                        onChange={(event) => onWorkspaceClone(event.target.checked)}
                      />
                      <span>Clone mode</span>
                    </label>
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
                    <label
                      className="field workspace-sub-field"
                      htmlFor={`${id}-extra-path-${mount.id}`}
                    >
                      <span>
                        Host folder <span className="sr-only">(required)</span>
                      </span>
                    </label>
                    <div className="path-row workspace-path-row">
                      <input
                        id={`${id}-extra-path-${mount.id}`}
                        value={mount.path}
                        required
                        placeholder="Absolute folder path"
                        aria-invalid={showPathError ? "true" : undefined}
                        aria-describedby={
                          showPathError ? `${id}-extra-path-err-${mount.id}` : undefined
                        }
                        onChange={(event) =>
                          onUpdateAdditionalWorkspace(mount.id, { path: event.target.value })
                        }
                        onBlur={() =>
                          setExtraTouched((previous) => ({ ...previous, [mount.id]: true }))
                        }
                      />
                      <button
                        type="button"
                        className="btn"
                        onClick={() => onBrowse({ additional: mount.id })}
                      >
                        Browse…
                      </button>
                    </div>
                    {showPathError && (
                      <p
                        id={`${id}-extra-path-err-${mount.id}`}
                        className="review-field-error"
                        role="alert"
                      >
                        {pathError}
                      </p>
                    )}
                    <div className="workspace-extra-options">
                      <label
                        className="field workspace-sub-field"
                        htmlFor={`${id}-extra-target-${mount.id}`}
                      >
                        <span>
                          Mount path in sandbox{" "}
                          <span className="help workspace-opt">(optional)</span>
                        </span>
                        <input
                          id={`${id}-extra-target-${mount.id}`}
                          value={mount.target}
                          placeholder="Same as host path (e.g. /workspace/libs)"
                          aria-invalid={showTargetError ? "true" : undefined}
                          aria-describedby={
                            showTargetError ? `${id}-extra-target-err-${mount.id}` : undefined
                          }
                          onChange={(event) =>
                            onUpdateAdditionalWorkspace(mount.id, { target: event.target.value })
                          }
                        />
                        {showTargetError && (
                          <span
                            id={`${id}-extra-target-err-${mount.id}`}
                            className="review-field-error"
                            role="alert"
                          >
                            {targetError}
                          </span>
                        )}
                      </label>
                      <label
                        className="check workspace-check workspace-ro-check"
                        htmlFor={`${id}-extra-ro-${mount.id}`}
                      >
                        <input
                          id={`${id}-extra-ro-${mount.id}`}
                          type="checkbox"
                          checked={mount.readOnly}
                          onChange={(event) =>
                            onUpdateAdditionalWorkspace(mount.id, {
                              readOnly: event.target.checked,
                            })
                          }
                        />
                        <span>Read-only</span>
                      </label>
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
                <button
                  type="button"
                  className="btn small"
                  onClick={onAddAdditionalWorkspace}
                >
                  <Icon name="plus" size={14} /> Add additional workspace
                </button>
              </div>
            </>
          )}
        </section>

        <div className="actionbar">
          <button type="button" className="btn wizard-back" onClick={onBack}>
            Back
          </button>
          <button
            type="submit"
            name="action"
            value="save"
            className="btn"
            disabled={!canSubmit}
          >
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
            onClick={() => setAdvancedOpen(false)}
          />
          <aside
            ref={drawerRef}
            id={`${id}-advanced-sidebar`}
            className="review-advanced-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-advanced-title`}
          >
            <div className="review-advanced-head">
              <h3 id={`${id}-advanced-title`}>Advanced options</h3>
              <button
                ref={drawerCloseRef}
                type="button"
                className="iconbtn"
                aria-label="Close advanced options"
                onClick={() => setAdvancedOpen(false)}
              >
                <Icon name="close" size={16} />
              </button>
            </div>
            <div className="review-advanced-body">
              {!editing && (
                <section className="review-advanced-section" aria-labelledby={`${id}-save-title`}>
                  <h4 id={`${id}-save-title`}>Save location</h4>
                  <label className="sr-only" htmlFor={`${id}-path`}>
                    Template file path (optional)
                  </label>
                  <div className="path-row">
                    <input
                      id={`${id}-path`}
                      value={savePath}
                      disabled={busy}
                      placeholder="Sandy’s default location"
                      aria-describedby={`${id}-path-help`}
                      onChange={(event) => onSavePath(event.target.value)}
                      onKeyDown={(event) => {
                        // The drawer lives inside the review form; Enter here
                        // must not trigger Save template behind the backdrop.
                        if (event.key === "Enter") event.preventDefault();
                      }}
                    />
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      onClick={() => onBrowse("path")}
                    >
                      Choose file…
                    </button>
                  </div>
                  <p className="help" id={`${id}-path-help`}>
                    Leave blank to let Sandy store it in its template library, outside any
                    workspace.
                  </p>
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
                <h4 id={`${id}-env-title`}>Environment file</h4>
                <pre className="catalog-yaml" aria-label="Environment YAML preview">
                  <code>{previewTemplate(request)}</code>
                </pre>
                <p className="help">The real file and final path appear after saving.</p>
              </section>

              <section className="review-advanced-section" aria-labelledby={`${id}-tech-title`}>
                <h4 id={`${id}-tech-title`}>Technical details</h4>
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
