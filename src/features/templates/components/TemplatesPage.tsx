import { useCallback, useEffect, useRef, useState, type Ref } from "react";
import type { SavedTemplate } from "../../../domain/templates";
import {
  addLocalTemplate,
  listTemplates,
  pickLocalTemplateFile,
  templateWarnings,
  updateTemplateYaml,
} from "../../../domain/templates";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import { ToastHost, type ToastNotice } from "../../../common/components/Toast";
import { SearchField } from "../../../common/components/SearchField";
import { copyText } from "../../../common/lib/clipboard";
import { ACTION_TIMEOUT_MS, withActionTimeout } from "../../../common/lib/actionTimeout";
import { DeleteTemplateDialog } from "./DeleteTemplateDialog";
import { TemplateInspector } from "./TemplateInspector";
import { PageHead } from "../../../common/components/PageHead";
import "./TemplatesPage.css";

export interface TemplatesPageProps {
  leaveGuard?: Ref<(leave: () => void) => void>;
  /** Whether Templates is the visible page (false while hidden behind the edit/create or launch pane). */
  active?: boolean;
  onCreate: () => void;
  /** Opens the edit wizard for the template with this id. */
  onEdit?: (templateId: string) => void;
  /** Opens the launch pane for this template. */
  onLaunch: (template: SavedTemplate) => void;
  /** Bumped by the host when templates changed outside this page, e.g. the create wizard saved one while this page stayed mounted under the pane. */
  revision?: number;
}

export default function TemplatesPage({
  leaveGuard,
  active = true,
  onCreate,
  onEdit,
  onLaunch,
  revision,
}: TemplatesPageProps) {
  const mounted = useMountedRef();
  const [templates, setTemplates] = useState<SavedTemplate[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [warningsError, setWarningsError] = useState<string | null>(null);
  const [notice, setNotice] = useState<ToastNotice | null>(null);
  const [search, setSearch] = useState("");
  const [inspected, setInspected] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<SavedTemplate | null>(null);
  const [addingLocal, setAddingLocal] = useState(false);
  const [addLocalError, setAddLocalError] = useState<string | null>(null);
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const [pendingDeleteFocus, setPendingDeleteFocus] = useState<{
    deletedId: string;
    nextId: string | null;
    previousId: string | null;
  } | null>(null);
  const loadingLock = useRef(false);
  const addLocalLock = useRef(false);
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    if (loadingLock.current) return;
    loadingLock.current = true;
    const requestGeneration = generation.current;
    setLoading(true);
    setError(null);
    setWarningsError(null);
    try {
      const [templatesResult, warningsResult] = await Promise.allSettled([
        listTemplates(),
        templateWarnings(),
      ]);
      if (!mounted.current || requestGeneration !== generation.current) return;
      if (templatesResult.status === "fulfilled") {
        setTemplates(templatesResult.value);
      } else {
        setError(String(templatesResult.reason));
      }
      if (warningsResult.status === "fulfilled") {
        setWarnings(warningsResult.value);
      } else {
        setWarningsError(String(warningsResult.reason));
      }
    } finally {
      if (requestGeneration === generation.current) {
        loadingLock.current = false;
        if (mounted.current) setLoading(false);
      }
    }
  }, [mounted]);

  useEffect(() => {
    generation.current += 1;
    loadingLock.current = false;
    void refresh();
    return () => {
      generation.current += 1;
    };
    // `revision` re-runs the initial load: the page stays mounted while the create wizard pane is open, so it cannot reload by remounting.
  }, [refresh, revision]);

  const visible = (templates ?? []).filter((template) =>
    `${template.name} ${template.agent} ${template.workspace} ${template.additionalWorkspaces.map((mount) => mount.path).join(" ")} ${template.path}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const detail = (templates ?? []).find((template) => template.id === inspected) ?? null;

  useEffect(() => {
    if (!pendingDeleteFocus || inspected !== null || deleting !== null || loading) return;
    const row = (id: string | null) =>
      id && id !== pendingDeleteFocus.deletedId
        ? pageRef.current?.querySelector<HTMLButtonElement>(
            `[data-template-row="${CSS.escape(id)}"]`,
          )
        : null;
    const target =
      row(pendingDeleteFocus.nextId) ??
      row(pendingDeleteFocus.previousId) ??
      pageRef.current?.querySelector<HTMLInputElement>('input[aria-label="Search templates"]');
    setPendingDeleteFocus(null);
    target?.focus();
  }, [pendingDeleteFocus, inspected, deleting, loading, templates]);

  const copyYaml = async (content: string) => {
    try {
      await copyText(content);
      setNotice({ kind: "success", text: "YAML copied" });
    } catch {
      setNotice({ kind: "error", text: "Couldn’t copy the YAML. Select and copy it manually." });
    }
  };

  const copyPath = async (path: string) => {
    try {
      await copyText(path);
      setNotice({ kind: "success", text: "Template path copied" });
    } catch {
      setNotice({ kind: "error", text: "Couldn’t copy the file path." });
    }
  };

  const saveYaml = async (template: SavedTemplate, content: string) => {
    const updated = await withActionTimeout(
      ACTION_TIMEOUT_MS,
      "Saving environment YAML did not finish in time. Try again.",
      () => updateTemplateYaml(template, content),
    );
    if (!mounted.current) return;
    setTemplates((previous) =>
      previous ? previous.map((item) => (item.id === updated.id ? updated : item)) : [updated],
    );
    setNotice({ kind: "success", text: "Environment YAML saved." });
  };

  const addLocalFile = async () => {
    if (addLocalLock.current) return;
    addLocalLock.current = true;
    setAddingLocal(true);
    setAddLocalError(null);
    try {
      const path = await pickLocalTemplateFile();
      if (!path || !mounted.current) return;
      const added = await addLocalTemplate(path);
      if (!mounted.current) return;
      setNotice({ kind: "success", text: `Added ${added.name} from local file.` });
      await refresh();
    } catch (failure) {
      if (mounted.current) setAddLocalError(String(failure));
    } finally {
      addLocalLock.current = false;
      if (mounted.current) setAddingLocal(false);
    }
  };

  return (
    <div ref={pageRef} className={`templatehome ${detail ? "pane-open" : ""}`}>
      {detail ? (
        <TemplateInspector
          key={detail.id}
          leaveGuard={leaveGuard}
          active={active}
          template={detail}
          onBack={() => {
            setInspected(null);
            requestAnimationFrame(() =>
              document
                .querySelector<HTMLButtonElement>(`[data-template-row="${CSS.escape(detail.id)}"]`)
                ?.focus(),
            );
          }}
          onEdit={onEdit}
          onDelete={(template, trigger) => {
            returnFocus.current = trigger;
            setDeleting(template);
          }}
          onLaunch={onLaunch}
          onCopyYaml={(content) => void copyYaml(content)}
          onCopyPath={(path) => void copyPath(path)}
          onSaveYaml={(content) => saveYaml(detail, content)}
        />
      ) : (
        <>
          <PageHead
            title="Templates"
            subtitle="Reuse a saved environment or a local environment file to start a sandbox."
            action={
              templates?.length !== 0 && (
                <div className="actions">
                  <button
                    type="button"
                    className="btn"
                    disabled={addingLocal}
                    onClick={() => void addLocalFile()}
                  >
                    <Icon name="folder" size={16} />{" "}
                    <span>{addingLocal ? "Adding…" : "Add local file"}</span>
                  </button>
                  <button type="button" className="btn primary" onClick={onCreate}>
                    <Icon name="plus" size={18} /> <span>Create template</span>
                  </button>
                </div>
              )
            }
          />
          <section className="panel" aria-busy={loading}>
            <div className="listhead">
              <h2>Saved on this computer</h2>
              {templates !== null && <span className="badge">{templates.length}</span>}
              <SearchField
                value={search}
                onChange={setSearch}
                placeholder="Search templates…"
                label="Search templates"
              />
              <button
                type="button"
                className="iconbtn"
                aria-label="Refresh templates"
                disabled={loading}
                onClick={() => void refresh()}
              >
                <Icon name="refresh" size={16} />
              </button>
            </div>
            <div className="templatelinks">
              {addLocalError && (
                <div className="panelnotice">
                  <ErrorBanner
                    title="Couldn’t add the local environment file."
                    actionLabel="Dismiss"
                    onAction={() => setAddLocalError(null)}
                  >
                    <p>{addLocalError}</p>
                  </ErrorBanner>
                </div>
              )}
              {error && (
                <div className="panelnotice">
                  <ErrorBanner
                    title="Couldn’t load saved templates."
                    actionLabel="Try again"
                    disabled={loading}
                    onAction={() => void refresh()}
                  >
                    <p>{error}</p>
                  </ErrorBanner>
                </div>
              )}
              {warningsError && (
                <div className="panelnotice">
                  <ErrorBanner
                    title="Couldn’t check template file warnings."
                    actionLabel="Retry file check"
                    disabled={loading}
                    onAction={() => void refresh()}
                  >
                    <p>{warningsError}</p>
                  </ErrorBanner>
                </div>
              )}
              {warnings.length > 0 && (
                <details className="warnings" open>
                  <summary>Template file warnings ({warnings.length})</summary>
                  <p>
                    Some saved files could not be read. Readable templates are still available
                    below.
                  </p>
                  <ul>
                    {warnings.map((warning, index) => (
                      <li key={index}>{warning}</li>
                    ))}
                  </ul>
                </details>
              )}
              {loading && templates === null && (
                <div className="empty" role="status">
                  <p className="help">
                    <span className="spinner" /> Loading saved templates…
                  </p>
                </div>
              )}
              {templates !== null && templates.length === 0 && (
                <div className="empty">
                  <span className="avatar">
                    <Icon name="kit" size={22} />
                  </span>
                  <h3>A starting point worth keeping</h3>
                  <p>
                    Save an environment with an agent and compatible mixins, or add an existing
                    local environment file to reuse it here.
                  </p>
                  <div className="actions">
                    <button
                      type="button"
                      className="btn"
                      disabled={addingLocal}
                      onClick={() => void addLocalFile()}
                    >
                      <Icon name="folder" size={16} />{" "}
                      <span>{addingLocal ? "Adding…" : "Add local file"}</span>
                    </button>
                    <button type="button" className="btn primary" onClick={onCreate}>
                      Create template
                    </button>
                  </div>
                </div>
              )}
              {!!templates?.length && (
                <>
                  {!visible.length && (
                    <div className="empty">
                      <span className="avatar sand">
                        <Icon name="search" size={22} />
                      </span>
                      <h3>No matching templates</h3>
                      <p>Try a name, agent, workspace, or file path.</p>
                      <button type="button" className="btn" onClick={() => setSearch("")}>
                        Clear search
                      </button>
                    </div>
                  )}
                  {visible.map((template) => (
                    <div className="template-row" key={template.id}>
                      <button
                        type="button"
                        className="linkrow"
                        data-template-row={template.id}
                        onClick={() => {
                          setPendingDeleteFocus(null);
                          setInspected(template.id);
                        }}
                      >
                        <Icon name="template" size={20} />
                        <span>
                          <strong>{template.name}</strong>
                          <small>
                            {template.agent} ·{" "}
                            {template.source === "local_file"
                              ? "Local file"
                              : template.wizardEditable === false || template.kitVersion === null
                                ? "Custom YAML"
                                : `Kit v${template.kitVersion}`}{" "}
                            ·{" "}
                            {template.workspace ||
                              (template.additionalWorkspaces.length
                                ? `${template.additionalWorkspaces.length} additional ${
                                    template.additionalWorkspaces.length === 1
                                      ? "workspace"
                                      : "workspaces"
                                  }`
                                : template.kitMounts?.length ? "Kit mounts" : "mountless")}
                          </small>
                        </span>
                        <Icon name="chevron-right" size={16} />
                      </button>
                      <button
                        className="btn small"
                        aria-label={`Launch ${template.name}`}
                        onClick={() => onLaunch(template)}
                      >
                        <Icon name="play" size={15} /> Launch
                      </button>
                    </div>
                  ))}
                  {search && (
                    <p className="resultcount" role="status">
                      Showing {visible.length} of {templates.length} templates
                    </p>
                  )}
                </>
              )}
            </div>
          </section>
        </>
      )}
      {deleting && (
        <DeleteTemplateDialog
          key={`delete-${deleting.id}`}
          template={deleting}
          onDeleted={() => {
            const visibleIds = visible.map((template) => template.id);
            const index = visibleIds.indexOf(deleting.id);
            setPendingDeleteFocus({
              deletedId: deleting.id,
              nextId: index >= 0 ? (visibleIds[index + 1] ?? null) : null,
              previousId: index >= 0 ? (visibleIds[index - 1] ?? null) : null,
            });
            setInspected(null);
            void refresh();
          }}
          onClose={(deleted) => {
            const trigger = returnFocus.current;
            const deletedId = deleting.id;
            setDeleting(null);
            if (deleted) return;
            // Close events fire before the browser restores focus to the dialog's opener; wait a frame so the inspector trigger wins.
            requestAnimationFrame(() => {
              if (trigger?.isConnected) {
                trigger.focus();
                return;
              }
              pageRef.current
                ?.querySelector<HTMLElement>(
                  `[data-template-row="${CSS.escape(deletedId)}"], input[aria-label="Search templates"]`,
                )
                ?.focus();
            });
          }}
        />
      )}
      <ToastHost notice={notice} onDismiss={() => setNotice(null)} />
    </div>
  );
}
