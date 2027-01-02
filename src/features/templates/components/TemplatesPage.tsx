import { useCallback, useEffect, useLayoutEffect, useRef, useState, type Ref } from "react";
import { EmptyState } from "../../../common/components/EmptyState";
import {
  Panel,
  PanelFooter,
  PanelHeader,
  PanelNotice,
} from "../../../common/components/Panel";
import { LinkRow } from "../../../common/components/LinkRow";
import { Button } from "../../../common/components/Button";
import { Badge } from "../../../common/components/Badge";
import { Spinner } from "../../../common/components/Progress";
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
import { ActionGroup } from "../../../common/components/ActionBar";
import { Disclosure } from "../../../common/components/Disclosure";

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
  const paneOrigin = useRef<{
    kind: "list" | "detail";
    templateId?: string;
    trigger?: HTMLElement | null;
    mainScrollTop: number;
    detailScrollTop: number;
  } | null>(null);
  const wasActive = useRef(active);
  const loadingLock = useRef(false);
  const addLocalLock = useRef(false);
  const generation = useRef(0);

  // The shell hides this page and clamps `.main` to overflow:hidden while a full-height pane is open, so remember page scroll and originating control before the pane takes over.
  const rememberOrigin = (origin: {
    kind: "list" | "detail";
    templateId?: string;
    trigger?: HTMLElement | null;
  }) => {
    const main = document.querySelector<HTMLElement>(".main");
    const detailScroller = document.querySelector<HTMLElement>(
      ".template-inspector-host .panecontent",
    );
    paneOrigin.current = {
      ...origin,
      trigger: origin.trigger ?? null,
      mainScrollTop: main?.scrollTop ?? 0,
      detailScrollTop: detailScroller?.scrollTop ?? 0,
    };
  };

  useLayoutEffect(() => {
    const previous = wasActive.current;
    wasActive.current = active;
    if (!active || previous) return;
    const origin = paneOrigin.current;
    paneOrigin.current = null;
    if (!origin) return;
    const main = document.querySelector<HTMLElement>(".main");
    const detailScroller = document.querySelector<HTMLElement>(
      ".template-inspector-host .panecontent",
    );
    if (origin.kind === "list") {
      const row = origin.templateId
        ? document.querySelector<HTMLButtonElement>(
            `[data-template-row="${CSS.escape(origin.templateId)}"]`,
          )
        : null;
      const trigger = origin.trigger?.isConnected ? origin.trigger : null;
      const target: HTMLElement | null =
        row ?? trigger ?? document.getElementById("main-content");
      target?.focus({ preventScroll: true });
    } else {
      document
        .querySelector<HTMLElement>(".template-inspector-host .panehead .pane-title")
        ?.focus({ preventScroll: true });
    }
    if (main) main.scrollTop = origin.mainScrollTop;
    if (origin.kind === "detail" && detailScroller) {
      detailScroller.scrollTop = origin.detailScrollTop;
    }
  }, [active]);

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
    <div
      ref={pageRef}
      className={detail ? "templatehome pane-open flex min-h-0 flex-1 flex-col" : "templatehome"}
    >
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
          onEdit={
            onEdit
              ? (templateId) => {
                  rememberOrigin({ kind: "detail", templateId });
                  onEdit(templateId);
                }
              : undefined
          }
          onDelete={(template, trigger) => {
            returnFocus.current = trigger;
            setDeleting(template);
          }}
          onLaunch={(template) => {
            rememberOrigin({ kind: "detail", templateId: template.id });
            onLaunch(template);
          }}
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
                <ActionGroup>
                  <Button
                    disabled={addingLocal}
                    onClick={() => void addLocalFile()}
                  >
                    <Icon name="folder" size={16} />{" "}
                    <span>{addingLocal ? "Adding…" : "Add local file"}</span>
                  </Button>
                  <Button
                    variant="primary"
                    onClick={(event) => {
                      rememberOrigin({ kind: "list", trigger: event.currentTarget });
                      onCreate();
                    }}
                  >
                    <Icon name="plus" size={18} /> <span>Create template</span>
                  </Button>
                </ActionGroup>
              )
            }
          />
          <Panel as="section" aria-busy={loading}>
            <PanelHeader>
              <h2>Saved on this computer</h2>
              {templates !== null && <Badge>{templates.length}</Badge>}
              <SearchField
                value={search}
                onChange={setSearch}
                placeholder="Search templates…"
                label="Search templates"
              />
              <Button
                variant="icon"
                aria-label="Refresh templates"
                disabled={loading}
                onClick={() => void refresh()}
              >
                <Icon name="refresh" size={16} />
              </Button>
            </PanelHeader>
            <div className="[&_.linkrow>svg:first-child]:bg-blue-soft [&_.linkrow>svg:first-child]:text-blue">
              {addLocalError && (
                <PanelNotice>
                  <ErrorBanner
                    title="Couldn’t add the local environment file."
                    actionLabel="Dismiss"
                    onAction={() => setAddLocalError(null)}
                  >
                    <p>{addLocalError}</p>
                  </ErrorBanner>
                </PanelNotice>
              )}
              {error && (
                <PanelNotice>
                  <ErrorBanner
                    title="Couldn’t load saved templates."
                    actionLabel="Try again"
                    disabled={loading}
                    onAction={() => void refresh()}
                  >
                    <p>{error}</p>
                  </ErrorBanner>
                </PanelNotice>
              )}
              {warningsError && (
                <PanelNotice>
                  <ErrorBanner
                    title="Couldn’t check template file warnings."
                    actionLabel="Retry file check"
                    disabled={loading}
                    onAction={() => void refresh()}
                  >
                    <p>{warningsError}</p>
                  </ErrorBanner>
                </PanelNotice>
              )}
              {warnings.length > 0 && (
                <Disclosure
                  tone="warning"
                  open
                  className="mx-4 mt-3.5"
                  summary={`Template file warnings (${warnings.length})`}
                >
                  <p>
                    Some saved files could not be read. Readable templates are still available
                    below.
                  </p>
                  <ul>
                    {warnings.map((warning, index) => (
                      <li key={index}>{warning}</li>
                    ))}
                  </ul>
                </Disclosure>
              )}
              {loading && templates === null && (
                <EmptyState role="status">
                  <p className="mt-2 block text-body-sm font-normal leading-relaxed text-muted [overflow-wrap:anywhere]">
                    <Spinner /> Loading saved templates…
                  </p>
                </EmptyState>
              )}
              {templates !== null && templates.length === 0 && (
                <EmptyState>
                  <span className="avatar">
                    <Icon name="kit" size={22} />
                  </span>
                  <h3>A starting point worth keeping</h3>
                  <p>
                    Save an environment with an agent and compatible mixins, or add an existing
                    local environment file to reuse it here.
                  </p>
                  <ActionGroup>
                    <Button
                      disabled={addingLocal}
                      onClick={() => void addLocalFile()}
                    >
                      <Icon name="folder" size={16} />{" "}
                      <span>{addingLocal ? "Adding…" : "Add local file"}</span>
                    </Button>
                    <Button
                      variant="primary"
                      onClick={(event) => {
                        rememberOrigin({ kind: "list", trigger: event.currentTarget });
                        onCreate();
                      }}
                    >
                      Create template
                    </Button>
                  </ActionGroup>
                </EmptyState>
              )}
              {!!templates?.length && (
                <>
                  {!visible.length && (
                    <EmptyState>
                      <span className="avatar sand">
                        <Icon name="search" size={22} />
                      </span>
                      <h3>No matching templates</h3>
                      <p>Try a name, agent, workspace, or file path.</p>
                      <Button onClick={() => setSearch("")}>
                        Clear search
                      </Button>
                    </EmptyState>
                  )}
                  {visible.map((template) => (
                    <div
                      className="flex items-center gap-sm border-b border-line pr-md last:border-b-0 [&_.btn]:shrink-0 [&_.linkrow]:min-w-0 [&_.linkrow]:border-b-0 [&_small]:block [&_small]:truncate"
                      key={template.id}
                    >
                      <LinkRow
                        data-template-row={template.id}
                        onClick={() => {
                          setPendingDeleteFocus(null);
                          setInspected(template.id);
                        }}
                       leading={<Icon name="template" size={20} />} description={<>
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
                          </>} >{template.name}</LinkRow>
                      <Button
                        size="small"
                        aria-label={`Launch ${template.name}`}
                        onClick={(event) => {
                          rememberOrigin({
                            kind: "list",
                            templateId: template.id,
                            trigger: event.currentTarget,
                          });
                          onLaunch(template);
                        }}
                      >
                        <Icon name="play" size={15} /> Launch
                      </Button>
                    </div>
                  ))}
                  {search && (
                    <PanelFooter>
                      Showing {visible.length} of {templates.length} templates
                    </PanelFooter>
                  )}
                </>
              )}
            </div>
          </Panel>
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
