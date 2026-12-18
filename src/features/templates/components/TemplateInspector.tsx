import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import type { SavedTemplate } from "../../../domain/templates";
import { actionErrorMessage } from "../../../common/lib/actionTimeout";
import { Pane } from "../../../common/components/Pane";
import Icon from "../../../common/components/Icon";
import { analyzeSbxEnvYaml } from "../yaml/analyze";
import {
  applyLineEnding,
  detectLineEnding,
  normalizeLineEndings,
} from "../yaml/utilities";
import { YamlEditor, type YamlEditorHandle } from "./YamlEditor";
import "./TemplateInspector.css";

const FOCUSABLE_SELECTOR =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

function shortKitLabel(source: string): string {
  const dirMatch = /[?&]dir=([^&]+)/.exec(source);
  if (dirMatch) {
    try {
      const decoded = decodeURIComponent(dirMatch[1]);
      return decoded.split("/").filter(Boolean).pop() ?? source;
    } catch {
      return dirMatch[1];
    }
  }
  const clean = source.replace(/[?#].*$/, "");
  const parts = clean.split("/").filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : source;
}

export function TemplateInspector({
  leaveGuard,
  active = true,
  template,
  onBack,
  onEdit,
  onDelete,
  onLaunch,
  onCopyYaml,
  onCopyPath,
  onSaveYaml,
}: {
  leaveGuard?: Ref<(leave: () => void) => void>;
  active?: boolean;
  template: SavedTemplate;
  onBack: () => void;
  onEdit?: (templateId: string) => void;
  /** The triggering button is passed back so focus can return to it after the dialog closes. */
  onDelete: (template: SavedTemplate, trigger: HTMLButtonElement) => void;
  onLaunch: (template: SavedTemplate) => void;
  onCopyYaml: (content: string) => void;
  onCopyPath?: (path: string) => void;
  onSaveYaml?: (content: string) => Promise<void>;
}) {
  const id = useId();
  const drawerId = `${id}-advanced-drawer`;
  const isLocalFile = template.source === "local_file";
  const wizardEditable = !isLocalFile && template.kitVersion !== null && template.wizardEditable !== false;

  const editorRef = useRef<YamlEditorHandle>(null);
  const advancedButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const wasAdvancedOpen = useRef(false);
  const pendingJumpLine = useRef<number | null>(null);
  const savingRef = useRef(false);

  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [draft, setDraft] = useState(() => normalizeLineEndings(template.content));
  const [lastSyncedContent, setLastSyncedContent] = useState(template.content);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);

  // Sync draft when the saved template reloads from an external edit (e.g. wizard). The draft is LF while `template.content` keeps the file's raw line endings, so both sides compare normalized; a raw comparison never matches and the editor would silently stop tracking external changes.
  if (template.content !== lastSyncedContent) {
    setLastSyncedContent(template.content);
    if (normalizeLineEndings(draft) === normalizeLineEndings(lastSyncedContent)) {
      setDraft(normalizeLineEndings(template.content));
    }
  }

  const dirty = normalizeLineEndings(draft) !== normalizeLineEndings(template.content);
  const analysis = useMemo(() => analyzeSbxEnvYaml(draft), [draft]);
  const live = analysis.summary;

  const displayName = live.validSyntax && live.name ? live.name : template.name;
  const displayAgent = live.validSyntax && live.agent ? live.agent : template.agent;
  const displayWorkspace = live.validSyntax ? (live.workspace ?? "") : template.workspace;
  const displayWorkspaceClone = live.validSyntax ? live.workspaceClone : template.workspaceClone;
  const displayExtraWorkspaces = live.validSyntax
    ? live.additionalWorkspaces
    : template.additionalWorkspaces;
  const displayMcp = live.validSyntax ? live.mcpServers : (template.mcpServers ?? []);
  const displayKits = live.validSyntax ? live.kits : [];
  const hasKitMounts = Boolean(live.validSyntax ? live.mountsCount : template.kitMounts?.length);

  useEffect(() => {
    if (advancedOpen) {
      const targetLine = pendingJumpLine.current;
      pendingJumpLine.current = null;
      if (targetLine !== null) {
        requestAnimationFrame(() => editorRef.current?.jumpToLine(targetLine, 1));
      } else {
        drawerCloseRef.current?.focus();
      }
    } else if (wasAdvancedOpen.current) {
      advancedButtonRef.current?.focus();
    }
    wasAdvancedOpen.current = advancedOpen;
  }, [advancedOpen]);

  useEffect(() => {
    if (!advancedOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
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
      const activeEl = document.activeElement;
      const inside = activeEl instanceof HTMLElement && drawer.contains(activeEl);
      if (event.shiftKey && (!inside || activeEl === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || activeEl === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [advancedOpen]);

  const handleSave = async (): Promise<boolean> => {
    if (!onSaveYaml || savingRef.current || !dirty || analysis.errorCount > 0) return false;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      // `template.content` is the raw `expected_content` token, so the file's existing line-ending style is the one to write back.
      await onSaveYaml(applyLineEnding(draft, detectLineEnding(template.content)));
      setPendingLeave(null);
      return true;
    } catch (error) {
      setSaveError(actionErrorMessage(error));
      setAdvancedOpen(true);
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const requestLeave = (leave: () => void) => {
    if (savingRef.current) return;
    if (dirty) {
      setAdvancedOpen(false);
      setPendingLeave(() => leave);
      return;
    }
    leave();
  };
  useImperativeHandle(leaveGuard, () => requestLeave);

  const openYamlAtSection = (section: string) => {
    const line = analysis.sectionLines[section] ?? 1;
    if (advancedOpen) {
      editorRef.current?.jumpToLine(line, 1);
      return;
    }
    pendingJumpLine.current = line;
    setAdvancedOpen(true);
  };

  const sectionChips: Array<{ section: string; label: string }> = [];
  if (live.cpus || live.memory || live.gpu || live.display || live.skills) {
    const parts: string[] = [];
    if (live.cpus) parts.push(`${live.cpus} ${live.cpus === 1 ? "CPU" : "CPUs"}`);
    if (live.memory) parts.push(`${live.memory} RAM`);
    if (live.skills) parts.push(`skills: ${live.skills}`);
    if (live.gpu) parts.push("GPU");
    if (live.display) parts.push("Display");
    sectionChips.push({ section: "sandboxOptions", label: parts.join(" · ") });
  }
  if (live.ports.length > 0) {
    const portText =
      live.ports.length === 1
        ? `Port ${live.ports[0].sandbox}${live.ports[0].host ? `→${live.ports[0].host}` : ""}`
        : `${live.ports.length} ports`;
    sectionChips.push({ section: "ports", label: portText });
  }
  if (live.envCount > 0) {
    sectionChips.push({
      section: "env",
      label: `${live.envCount} ${live.envCount === 1 ? "env var" : "env vars"}`,
    });
  }
  if (live.argsCount > 0) {
    sectionChips.push({
      section: "args",
      label: `${live.argsCount} ${live.argsCount === 1 ? "arg" : "args"}`,
    });
  }
  if (live.secretsCount > 0) {
    sectionChips.push({
      section: "secrets",
      label: `${live.secretsCount} ${live.secretsCount === 1 ? "secret" : "secrets"}`,
    });
  }
  if (live.bindingsCount > 0) {
    sectionChips.push({
      section: "bindings",
      label: `${live.bindingsCount} ${live.bindingsCount === 1 ? "binding" : "bindings"}`,
    });
  }
  if (live.registriesCount > 0) {
    sectionChips.push({
      section: "registries",
      label: `${live.registriesCount} ${live.registriesCount === 1 ? "registry" : "registries"}`,
    });
  }
  if (live.mountsCount > 0) {
    sectionChips.push({
      section: "mounts",
      label: `${live.mountsCount} ${live.mountsCount === 1 ? "mount" : "mounts"}`,
    });
  }
  if (live.lifecycleCount > 0) {
    sectionChips.push({
      section: "lifecycle",
      label: `${live.lifecycleCount} ${live.lifecycleCount === 1 ? "lifecycle hook" : "lifecycle hooks"}`,
    });
  }

  return (
    <div className="template-inspector-host">
      <Pane
        active={active}
        label={displayName}
        backLabel="Templates"
        onBack={() => requestLeave(onBack)}
        subtitle={
          <span className="template-subtitle-badges">
            <span className="badge">{displayAgent}</span>
            {isLocalFile ? (
              <span className="badge accent">Local file</span>
            ) : wizardEditable ? (
              <span className="badge accent">Kit v{template.kitVersion}</span>
            ) : (
              <span className="badge accent">Custom YAML</span>
            )}
            {!displayWorkspace && displayExtraWorkspaces.length === 0 && !hasKitMounts && (
              <span className="badge">Mountless</span>
            )}
            {displayWorkspaceClone && <span className="badge">Clone mode</span>}
          </span>
        }
        actions={
          <>
            <button
              ref={advancedButtonRef}
              type="button"
              className="btn template-advanced-btn"
              aria-expanded={advancedOpen}
              aria-controls={drawerId}
              onClick={() => setAdvancedOpen((open) => !open)}
            >
              <Icon name="settings" size={16} />
              <span>Advanced</span>
              {dirty && (
                <span
                  className="template-advanced-dot"
                  role="img"
                  aria-label="Unsaved YAML changes"
                />
              )}
            </button>
            {onEdit && wizardEditable && (
              <button type="button" className="btn" disabled={dirty || saving} onClick={() => onEdit(template.id)}>
                <Icon name="edit" size={16} /> Edit
              </button>
            )}
            <button
              type="button"
              className="btn primary"
              disabled={dirty || saving}
              onClick={() => onLaunch(template)}
            >
              <Icon name="play" size={16} /> Launch
            </button>
          </>
        }
      >
        <div className="templatepanebody">
          {pendingLeave && dirty && (
            <div className="template-unsaved-banner" role="alert">
              <div className="template-unsaved-copy">
                <strong>You have unsaved YAML changes.</strong>
                <span>Save your edits before leaving, or discard them.</span>
              </div>
              <div className="template-unsaved-actions">
                <button
                  type="button"
                  className="btn small"
                  disabled={saving}
                  onClick={() => {
                    setPendingLeave(null);
                    setAdvancedOpen(true);
                  }}
                >
                  Keep editing
                </button>
                <button
                  type="button"
                  className="btn small danger"
                  disabled={saving}
                  onClick={() => {
                    setDraft(normalizeLineEndings(template.content));
                    setPendingLeave(null);
                    pendingLeave();
                  }}
                >
                  Discard &amp; leave
                </button>
                <button
                  type="button"
                  className="btn small primary"
                  disabled={saving || analysis.errorCount > 0}
                  onClick={() => {
                    void handleSave().then((saved) => {
                      if (saved) pendingLeave();
                    });
                  }}
                >
                  Save &amp; leave
                </button>
              </div>
            </div>
          )}

          <section className="panel template-overview" aria-label="Template overview">
            <div className="template-overview-grid">
              <div className="template-overview-item">
                <span className="template-overview-label">Workspace</span>
                <div className="template-overview-value">
                  {displayWorkspace ? (
                    <>
                      <code>{displayWorkspace}</code>
                      {displayWorkspaceClone && <span className="badge">Clone mode</span>}
                    </>
                  ) : displayExtraWorkspaces.length || hasKitMounts ? (
                    <span className="template-overview-muted">None</span>
                  ) : (
                    <span className="template-overview-muted">None (mountless)</span>
                  )}
                </div>
                {displayExtraWorkspaces.length > 0 && (
                  <ul className="template-extra-workspaces">
                    {displayExtraWorkspaces.map((mount, index) => (
                      <li key={`${mount.path}-${index}`}>
                        <code>{mount.path}</code>
                        {mount.target && (
                          <span>
                            {" → "}
                            <code>{mount.target}</code>
                          </span>
                        )}
                        {mount.readOnly && <span className="badge">Read-only</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="template-overview-item">
                <span className="template-overview-label">MCP servers</span>
                <div className="template-overview-value">
                  {displayMcp.length > 0 ? (
                    displayMcp.map((server) => (
                      <span className="badge" key={server}>
                        {server}
                      </span>
                    ))
                  ) : (
                    <span className="template-overview-muted">None</span>
                  )}
                </div>
              </div>

              <div className="template-overview-item">
                <span className="template-overview-label">Kits</span>
                <div className="template-overview-value">
                  {displayKits.length > 0 ? (
                    displayKits.map((kit, index) => (
                      <button
                        type="button"
                        key={`${kit}-${index}`}
                        className="badge template-chip-btn"
                        title={kit}
                        onClick={() => openYamlAtSection("kits")}
                      >
                        {shortKitLabel(kit)}
                      </button>
                    ))
                  ) : (
                    <span className="template-overview-muted">Built-in defaults</span>
                  )}
                </div>
              </div>

              <div className="template-overview-item">
                <span className="template-overview-label">Template file</span>
                <div className="template-overview-value template-file-row">
                  <code className="template-file-path">{template.path}</code>
                  {onCopyPath && (
                    <button
                      type="button"
                      className="iconbtn template-copy-path"
                      aria-label="Copy template file path"
                      title="Copy template file path"
                      onClick={() => onCopyPath(template.path)}
                    >
                      <Icon name="clipboard" size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {sectionChips.length > 0 && (
              <div className="template-section-chips" aria-label="Configured environment sections">
                {sectionChips.map((chip) => (
                  <button
                    type="button"
                    key={chip.section}
                    className="badge pill template-chip-btn"
                    onClick={() => openYamlAtSection(chip.section)}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            )}
          </section>

          <div className="template-danger">
            <div className="template-danger-copy">
              <strong>{isLocalFile ? "Remove from library" : "Delete template"}</strong>
              <span>
                {isLocalFile
                  ? "Removes this link from Sandy. Your local file and existing sandboxes stay untouched."
                  : "Permanently deletes this saved template file. Existing sandboxes keep running."}
              </span>
            </div>
            <button
              type="button"
              className="btn small danger"
              disabled={saving}
              onClick={(event) => onDelete(template, event.currentTarget)}
            >
              <Icon name="trash" size={14} /> {isLocalFile ? "Remove" : "Delete"}
            </button>
          </div>
        </div>
      </Pane>

      {advancedOpen && (
        <div className="template-advanced-layer">
          <button
            type="button"
            className="template-advanced-backdrop"
            aria-hidden="true"
            tabIndex={-1}
            onClick={() => setAdvancedOpen(false)}
          />
          <aside
            ref={drawerRef}
            id={drawerId}
            className="template-advanced-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-advanced-title`}
          >
            <div className="template-advanced-head">
              <div className="template-advanced-heading">
                <h2 id={`${id}-advanced-title`}>Environment YAML</h2>
                <code className="template-advanced-file">{template.path}</code>
              </div>
              <button
                ref={drawerCloseRef}
                type="button"
                className="iconbtn"
                aria-label="Close advanced YAML editor"
                onClick={() => setAdvancedOpen(false)}
              >
                <Icon name="close" size={16} />
              </button>
            </div>
            <div className="template-advanced-body">
              <YamlEditor
                ref={editorRef}
                templateName={template.name}
                value={draft}
                savedValue={normalizeLineEndings(template.content)}
                analysis={analysis}
                saving={saving}
                saveError={saveError}
                onChange={(next) => {
                  setDraft(next);
                  if (saveError) setSaveError(null);
                  if (normalizeLineEndings(next) === normalizeLineEndings(template.content)) {
                    setPendingLeave(null);
                  }
                }}
                onSave={() => void handleSave()}
                onRevert={() => {
                  setDraft(normalizeLineEndings(template.content));
                  setSaveError(null);
                  setPendingLeave(null);
                }}
                onCopy={() => onCopyYaml(draft)}
                onDismissError={() => setSaveError(null)}
              />
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
