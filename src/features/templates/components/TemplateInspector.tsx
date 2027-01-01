import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { Badge } from "../../../common/components/Badge";
import { Button } from "../../../common/components/Button";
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
import { Panel } from "../../../common/components/Panel";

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
    <div className="template-inspector-host relative flex min-h-0 flex-1 flex-col">
      <Pane
        active={active}
        label={displayName}
        backLabel="Templates"
        onBack={() => requestLeave(onBack)}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <Badge>{displayAgent}</Badge>
            {isLocalFile ? (
              <Badge variant="accent">Local file</Badge>
            ) : wizardEditable ? (
              <Badge variant="accent">Kit v{template.kitVersion}</Badge>
            ) : (
              <Badge variant="accent">Custom YAML</Badge>
            )}
            {!displayWorkspace && displayExtraWorkspaces.length === 0 && !hasKitMounts && (
              <Badge>Mountless</Badge>
            )}
            {displayWorkspaceClone && <Badge>Clone mode</Badge>}
          </span>
        }
        actions={
          <>
            <Button
              ref={advancedButtonRef}
              className="relative"
              aria-expanded={advancedOpen}
              aria-controls={drawerId}
              onClick={() => setAdvancedOpen((open) => !open)}
            >
              <Icon name="settings" size={16} />
              <span>Advanced</span>
              {dirty && (
                <span
                  className="template-advanced-dot size-[7px] shrink-0 rounded-pill bg-brand"
                  role="img"
                  aria-label="Unsaved YAML changes"
                />
              )}
            </Button>
            {onEdit && wizardEditable && (
              <Button disabled={dirty || saving} onClick={() => onEdit(template.id)}>
                <Icon name="edit" size={16} /> Edit
              </Button>
            )}
            <Button
              variant="primary"
              disabled={dirty || saving}
              onClick={() => onLaunch(template)}
            >
              <Icon name="play" size={16} /> Launch
            </Button>
          </>
        }
      >
        <div className="flex max-w-[960px] flex-col gap-[18px] pb-6">
          {pendingLeave && dirty && (
            <div
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-lg border border-sand-border bg-sand-soft px-4 py-3"
              role="alert"
            >
              <div className="flex flex-col gap-0.5 text-body-sm text-ink">
                <strong className="font-semibold">You have unsaved YAML changes.</strong>
                <span className="text-[13.5px] text-muted">
                  Save your edits before leaving, or discard them.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="small"
                  disabled={saving}
                  onClick={() => {
                    setPendingLeave(null);
                    setAdvancedOpen(true);
                  }}
                >
                  Keep editing
                </Button>
                <Button
                  size="small" variant="danger"
                  disabled={saving}
                  onClick={() => {
                    setDraft(normalizeLineEndings(template.content));
                    setPendingLeave(null);
                    pendingLeave();
                  }}
                >
                  Discard &amp; leave
                </Button>
                <Button
                  size="small" variant="primary"
                  disabled={saving || analysis.errorCount > 0}
                  onClick={() => {
                    void handleSave().then((saved) => {
                      if (saved) pendingLeave();
                    });
                  }}
                >
                  Save &amp; leave
                </Button>
              </div>
            </div>
          )}

          <Panel as="section" className="template-overview" aria-label="Template overview">
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-[18px] max-narrow:grid-cols-[minmax(0,1fr)] max-narrow:gap-3.5 max-narrow:px-4 max-narrow:py-3.5">
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[12.5px] font-semibold tracking-[0.01em] text-muted">
                  Workspace
                </span>
                <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-body-sm text-ink [&_code]:text-meta [&_code]:[overflow-wrap:anywhere]">
                  {displayWorkspace ? (
                    <>
                      <code>{displayWorkspace}</code>
                      {displayWorkspaceClone && <Badge>Clone mode</Badge>}
                    </>
                  ) : displayExtraWorkspaces.length || hasKitMounts ? (
                    <span className="text-muted">None</span>
                  ) : (
                    <span className="text-muted">None (mountless)</span>
                  )}
                </div>
                {displayExtraWorkspaces.length > 0 && (
                  <ul className="mb-0 mt-1 flex list-none flex-col gap-1 p-0">
                    {displayExtraWorkspaces.map((mount, index) => (
                      <li
                        key={`${mount.path}-${index}`}
                        className="flex flex-wrap items-center gap-1.5 text-[13.5px]"
                      >
                        <code>{mount.path}</code>
                        {mount.target && (
                          <span>
                            {" → "}
                            <code>{mount.target}</code>
                          </span>
                        )}
                        {mount.readOnly && <Badge>Read-only</Badge>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[12.5px] font-semibold tracking-[0.01em] text-muted">
                  MCP servers
                </span>
                <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-body-sm text-ink [&_code]:text-meta [&_code]:[overflow-wrap:anywhere]">
                  {displayMcp.length > 0 ? (
                    displayMcp.map((server) => (
                      <Badge key={server}>
                        {server}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-muted">None</span>
                  )}
                </div>
              </div>

              <div className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[12.5px] font-semibold tracking-[0.01em] text-muted">
                  Kits
                </span>
                <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-body-sm text-ink [&_code]:text-meta [&_code]:[overflow-wrap:anywhere]">
                  {displayKits.length > 0 ? (
                    displayKits.map((kit, index) => (
                      <Badge
                        key={`${kit}-${index}`}
                        as="button"
                        className="cursor-pointer border-0 hover:border-brand-border hover:bg-brand-faint hover:text-brand-dark"
                        title={kit}
                        onClick={() => openYamlAtSection("kits")}
                      >
                        {shortKitLabel(kit)}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-muted">Built-in defaults</span>
                  )}
                </div>
              </div>

              <div className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[12.5px] font-semibold tracking-[0.01em] text-muted">
                  Template file
                </span>
                <div className="flex min-w-0 flex-nowrap items-start gap-1 text-body-sm text-ink [&_code]:text-meta [&_code]:[overflow-wrap:anywhere]">
                  <code className="min-w-0 flex-1">{template.path}</code>
                  {onCopyPath && (
                    <Button
                      variant="icon"
                      className="template-copy-path -mt-0.5 size-[26px] p-1"
                      aria-label="Copy template file path"
                      title="Copy template file path"
                      onClick={() => onCopyPath(template.path)}
                    >
                      <Icon name="clipboard" size={14} />
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {sectionChips.length > 0 && (
              <div
                className="flex flex-wrap gap-1.5 border-t border-line bg-surface-soft px-5 py-3 max-narrow:px-4 max-narrow:py-2.5"
                aria-label="Configured environment sections"
              >
                {sectionChips.map((chip) => (
                  <Badge
                    key={chip.section}
                    as="button"
                    variant="pill"
                    className="cursor-pointer border border-line-strong px-2.5 py-0.5 text-[12.5px] hover:border-brand-border hover:bg-brand-faint hover:text-brand-dark"
                    onClick={() => openYamlAtSection(chip.section)}
                  >
                    {chip.label}
                  </Badge>
                ))}
              </div>
            )}
          </Panel>

          <div className="template-danger flex flex-wrap items-center justify-between gap-x-5 gap-y-3 rounded-lg border border-line bg-surface-soft px-[18px] py-3.5 max-narrow:px-3.5 max-narrow:py-3">
            <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-0.5">
              <strong className="text-[14.5px] font-semibold text-ink">
                {isLocalFile ? "Remove from library" : "Delete template"}
              </strong>
              <span className="text-[13.5px] text-muted">
                {isLocalFile
                  ? "Removes this link from Sandy. Your local file and existing sandboxes stay untouched."
                  : "Permanently deletes this saved template file. Existing sandboxes keep running."}
              </span>
            </div>
            <Button
              size="small" variant="danger"
              disabled={saving}
              onClick={(event) => onDelete(template, event.currentTarget)}
            >
              <Icon name="trash" size={14} /> {isLocalFile ? "Remove" : "Delete"}
            </Button>
          </div>
        </div>
      </Pane>

      {advancedOpen && (
        <div className="pointer-events-auto absolute inset-0 z-20 flex justify-end">
          <button
            type="button"
            className="absolute inset-0 cursor-default border-0 bg-[rgba(31,27,22,0.22)] p-0 animate-[template-fade-in_var(--hover)_var(--out)] motion-reduce:animate-none"
            aria-hidden="true"
            tabIndex={-1}
            onClick={() => setAdvancedOpen(false)}
          />
          <aside
            ref={drawerRef}
            id={drawerId}
            className="template-advanced-drawer relative z-[1] flex h-full w-[min(960px,calc(100%-48px))] flex-col border-l border-line-strong bg-paper shadow-[-12px_0_32px_rgba(24,21,18,0.14)] animate-[template-drawer-in_var(--panel)_var(--enter)] motion-reduce:animate-none max-narrow:w-full max-narrow:border-l-0"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-advanced-title`}
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-paper py-3 pl-[18px] pr-3.5">
              <div className="flex min-w-0 flex-col gap-0.5">
                <h2
                  id={`${id}-advanced-title`}
                  className="m-0 text-[16px] font-[650] tracking-[-0.15px]"
                >
                  Environment YAML
                </h2>
                <code className="truncate text-[12px] text-muted">{template.path}</code>
              </div>
              <Button
                ref={drawerCloseRef}
                variant="icon"
                aria-label="Close advanced YAML editor"
                onClick={() => setAdvancedOpen(false)}
              >
                <Icon name="close" size={16} />
              </Button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col">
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
