import { useCallback, useEffect, useRef, useState } from "react";
import type { LocalTemplate, SavedTemplate } from "../../../lib/templates";
import { listTemplates, readLocalTemplate, templateWarnings } from "../../../lib/templates";
import { pickTemplateFile } from "../../../lib/catalog";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import { useBusyReporting } from "../../../common/hooks/useBusyReporting";
import { ToastHost, type ToastNotice } from "../../../common/components/Toast";
import { SearchField } from "../../../common/components/SearchField";
import { copyText } from "../../../common/lib/clipboard";
import { LaunchDialog } from "./LaunchDialog";
import { DeleteTemplateDialog } from "./DeleteTemplateDialog";
import { TemplateInspector } from "./TemplateInspector";
import { PageHead } from "../../../common/components/PageHead";
import "./TemplatesPage.css";

export interface TemplatesPageProps {
  onCreate: () => void;
  /** Opens the edit wizard for the template with this id. */
  onEdit?: (templateId: string) => void;
  onBusyChange?: (busy: boolean) => void;
  /** Called with the new sandbox's name after a successful launch. */
  onLaunched?: (sandbox: string) => void;
}

export default function TemplatesPage({
  onCreate,
  onEdit,
  onBusyChange,
  onLaunched,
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
  const [selected, setSelected] = useState<SavedTemplate | null>(null);
  const [deleting, setDeleting] = useState<SavedTemplate | null>(null);
  const [localFile, setLocalFile] = useState<LocalTemplate | null>(null);
  const [pickingFile, setPickingFile] = useState(false);
  const pickLock = useRef(false);
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const loadingLock = useRef(false);
  const generation = useRef(0);

  useBusyReporting(selected !== null || localFile !== null, onBusyChange);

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
  }, [refresh]);

  const visible = (templates ?? []).filter((template) =>
    `${template.name} ${template.agent} ${template.workspace} ${template.path}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const detail = (templates ?? []).find((template) => template.id === inspected) ?? null;

  const copyYaml = async (template: SavedTemplate) => {
    try {
      await copyText(template.content);
      setNotice({ kind: "success", text: "YAML copied" });
    } catch {
      setNotice({ kind: "error", text: "Couldn’t copy the YAML. Select and copy it manually." });
    }
  };

  // The native file dialog reports cancellation as no path: reopening the
  // page state silently is the expected outcome, not an error.
  const launchFromFile = async () => {
    if (pickLock.current) return;
    pickLock.current = true;
    setPickingFile(true);
    try {
      const path = await pickTemplateFile();
      if (path) {
        const file = await readLocalTemplate(path);
        if (mounted.current) setLocalFile(file);
      }
    } catch (failure) {
      if (mounted.current) setNotice({ kind: "error", text: String(failure) });
    } finally {
      pickLock.current = false;
      if (mounted.current) setPickingFile(false);
    }
  };

  return (
    <div className={`templatehome ${detail ? "pane-open" : ""}`}>
      {detail ? (
        <TemplateInspector
          key={detail.id}
          template={detail}
          onBack={() => setInspected(null)}
          onEdit={onEdit}
          onDelete={(template, trigger) => {
            returnFocus.current = trigger;
            setDeleting(template);
          }}
          onLaunch={setSelected}
          onCopyYaml={() => void copyYaml(detail)}
        />
      ) : (
        <>
          <PageHead
            title="Templates"
            subtitle="Saved environments. New sandbox, same starting point."
            action={
              <div className="pagehead-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => void launchFromFile()}
                  disabled={pickingFile}
                >
                  <Icon name="folder" size={16} /> <span>Launch from file…</span>
                </button>
                <button type="button" className="btn primary" onClick={onCreate}>
                  <Icon name="create" size={16} /> <span>Create template</span>
                </button>
              </div>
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
                    Save an environment with an agent and compatible mixins, then reuse it here.
                  </p>
                  <button type="button" className="btn primary" onClick={onCreate}>
                    Create template
                  </button>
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
                    <button
                      type="button"
                      className="linkrow"
                      key={template.id}
                      data-template-row={template.id}
                      onClick={() => setInspected(template.id)}
                    >
                      <Icon name="template" size={20} />
                      <span>
                        <strong>{template.name}</strong>
                        <small>
                          {template.agent} · Kit v{template.kit_version} ·{" "}
                          {template.workspace || "mountless"}
                        </small>
                      </span>
                      <Icon name="chevron-right" size={16} />
                    </button>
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
      {selected && (
        // The dialog is a sibling of the detail pane, which uses the same
        // template id as its key; a distinct prefix keeps the two apart.
        <LaunchDialog
          key={`launch-${selected.id}`}
          target={{ kind: "saved", template: selected }}
          onLaunched={(text, sandbox) => {
            setNotice({ kind: "success", text });
            // The sandbox exists: show it in the dashboard's inspector.
            onLaunched?.(sandbox);
          }}
          onClose={() => setSelected(null)}
        />
      )}
      {localFile && (
        <LaunchDialog
          key={`launch-local-${localFile.path}`}
          target={{ kind: "local", file: localFile }}
          onLaunched={(text, sandbox) => {
            setNotice({ kind: "success", text });
            onLaunched?.(sandbox);
          }}
          onClose={() => setLocalFile(null)}
        />
      )}
      {deleting && (
        <DeleteTemplateDialog
          key={`delete-${deleting.id}`}
          template={deleting}
          onDeleted={() => {
            setInspected(null);
            void refresh();
          }}
          onClose={() => {
            setDeleting(null);
            // A delete from the pane unmounts its trigger button together
            // with the pane; focus lands on the template's row instead.
            if (returnFocus.current?.isConnected) {
              returnFocus.current.focus();
            } else {
              document
                .querySelector<HTMLButtonElement>(
                  `[data-template-row="${CSS.escape(deleting.id)}"]`,
                )
                ?.focus();
            }
          }}
        />
      )}
      <ToastHost notice={notice} onDismiss={() => setNotice(null)} />
    </div>
  );
}
