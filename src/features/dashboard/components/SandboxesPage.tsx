import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SandboxInfo, SetupStatus } from "../../../domain/sandbox";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { StatusStrip } from "../../../common/components/StatusStrip";
import { ToastHost } from "../../../common/components/Toast";
import { SandboxList } from "./SandboxList";
import { SandboxInspector } from "./SandboxInspector";
import { SandboxInspectorPlaceholder } from "./SandboxInspectorPlaceholder";
import { RemoveSandboxDialog } from "./RemoveSandboxDialog";
import { stateKind } from "../../../common/lib/sandboxState";
import { useSandboxDashboard } from "../hooks/useSandboxDashboard";
import { openSetupWindow, restartDaemon } from "../../../domain/sandbox";
import { ConnectDialog, lastMethod, rememberMethod, type Method } from "../../connect";
import { Desktop } from "../../desktop";
import { PageHead } from "../../../common/components/PageHead";
import "./SandboxesPage.css";

/** Move focus back into the dashboard when a control that triggered recovery unmounts with its notice. */
const focusDashboardFallback = (focused: boolean, list: HTMLDivElement | null) => {
  if (focused) {
    const inspector = document.querySelector<HTMLElement>(".inspector");
    const target = inspector?.querySelector<HTMLButtonElement>(
      ".inspector-back, .open-split > .btn",
    );
    target?.focus();
    return;
  }
  list?.querySelector<HTMLInputElement>("input")?.focus();
};

export interface SandboxesPageProps {
  desktopName: string | null;
  desktopActive: boolean;
  onDesktop: (name: string | null) => void;
  status: SetupStatus | null;
  /** Re-run the setup check after the daemon restarts. */
  onCheckSetup: () => Promise<SetupStatus | null>;
  /** A sandbox to select and inspect once the list reports it (launch handoff). */
  pendingSelection?: string | null;
  onPendingSelectionHandled?: () => void;
  onCreate: () => void;
  onCount: (count: number) => void;
}

export default function SandboxesPage({
  desktopName,
  desktopActive,
  onDesktop,
  status,
  onCheckSetup,
  pendingSelection,
  onPendingSelectionHandled,
  onCreate,
  onCount,
}: SandboxesPageProps) {
  // Only an explicit selection should replace the list on a small screen.
  const [media] = useState(() => window.matchMedia("(max-width: 979px)"));
  const [compact, setCompact] = useState(media.matches);
  const list = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null | undefined>(undefined);
  const [filter, setFilter] = useState<ReturnType<typeof stateKind> | "all">("all");
  const [connecting, setConnecting] = useState<SandboxInfo | null>(null);
  const [method, setMethod] = useState<Method>(lastMethod);
  const [dirty, setDirty] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const [removing, setRemoving] = useState<SandboxInfo | null>(null);
  const [search, setSearch] = useState("");
  const [restarting, setRestarting] = useState(false);
  const [restartError, setRestartError] = useState<string | null>(null);
  const retryIntent = useRef<HTMLElement | null>(null);
  const restartIntent = useRef<HTMLElement | null>(null);
  const installed = !!status?.sbxInstalled;
  const daemonRestartRequired = status?.daemonRestartRequired === true;
  const {
    sandboxes,
    error,
    refreshing,
    pending,
    notice,
    dismissNotice,
    notify,
    refresh,
    recordRemoved,
    runAction,
    isActionInFlight,
  } = useSandboxDashboard({ installed, onCount });

  useEffect(() => {
    const resize = () => setCompact(media.matches);
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, [media]);

  useEffect(() => {
    if (selected && sandboxes && !sandboxes.some((item) => item.name === selected)) {
      setSelected(null);
    }
  }, [sandboxes, selected]);

  // A launch handed off from another page selects the new sandbox as soon as the list confirms it exists — never assume state the CLI has not reported.
  useEffect(() => {
    if (!pendingSelection) return;
    if ((sandboxes ?? []).some((item) => item.name === pendingSelection)) {
      setFilter("all");
      setSearch("");
      setSelected(pendingSelection);
      onPendingSelectionHandled?.();
    }
  }, [pendingSelection, sandboxes, onPendingSelectionHandled]);

  const restartDaemonService = async () => {
    if (restarting) return;
    setRestarting(true);
    setRestartError(null);
    try {
      await restartDaemon();
      const next = await onCheckSetup();
      if (next === null) {
        setRestartError(
          "Docker Sandboxes restarted, but Sandy could not confirm the new version. Try again.",
        );
        return;
      }
      if (next.daemonRestartRequired) {
        setRestartError(
          "Docker Sandboxes is still running the previous version. Restart it again.",
        );
        return;
      }
      // The list request that failed during the mismatch is stale; load it now instead of waiting for the next poll.
      await refresh();
    } catch (failure) {
      setRestartError(String(failure));
    } finally {
      setRestarting(false);
    }
  };

  const focusListTarget = (preferred: HTMLElement | null) => {
    requestAnimationFrame(() => {
      const target = preferred?.isConnected
        ? preferred
        : list.current?.querySelector<HTMLInputElement>("input");
      target?.focus();
    });
  };

  const closeDetails = () => {
    const row =
      list.current?.querySelector<HTMLButtonElement>(".rowselect[aria-pressed=true]") ?? null;
    setSelected(null);
    focusListTarget(row);
  };

  const completeRemoval = (name: string) => {
    const rows = Array.from(list.current?.querySelectorAll<HTMLButtonElement>(".rowselect") ?? []);
    const index = rows.findIndex((button) => button.title === name);
    const neighbor = index >= 0 ? (rows[index + 1] ?? rows[index - 1] ?? null) : null;
    setSelected(null);
    focusListTarget(neighbor);
    recordRemoved(name);
  };

  const selectMethod = (next: Method) => {
    setMethod(next);
    rememberMethod(next);
  };
  const openConnection = (sandbox: SandboxInfo, next: Method) => {
    if (isActionInFlight(sandbox.name)) return;
    if (!compact) setSelected(sandbox.name);
    if (next === "desktop" && dirty && desktopName !== sandbox.name) {
      notify({
        kind: "error",
        text: `Save or discard your edits in ${desktopName} before opening another desktop.`,
      });
      return;
    }
    selectMethod(next);
    if (next === "desktop") {
      opener.current = document.activeElement as HTMLElement;
      onDesktop(sandbox.name);
    } else if (next === "vscode") {
      void runAction(sandbox.name, "vscode").catch(() => {});
    } else setConnecting(sandbox);
  };

  const openRemove = (sandbox: SandboxInfo) => {
    if (isActionInFlight(sandbox.name)) return;
    setSelected(sandbox.name);
    setRemoving(sandbox);
  };

  const all = sandboxes ?? [];
  const desktop = all.find((item) => item.name === desktopName);
  const visible = all.filter(
    (sandbox) =>
      (filter === "all" || filter === stateKind(sandbox.state)) &&
      `${sandbox.name} ${sandbox.agent} ${sandbox.workspaces.join(" ")}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  // An action can move the selected sandbox out of the active filter. Keep its detail visible until the user returns to the filtered list.
  const detail =
    selected === undefined && !compact
      ? visible[0]
      : all.find((sandbox) => sandbox.name === selected);
  const focused = compact && !!detail;
  const detailPending = detail ? pending.get(detail.name) : undefined;
  const detailRunning = !!detail && stateKind(detail.state) === "running";
  const needsSetup =
    status !== null && [status.sbxInstalled, status.signedIn].some((value) => value === false);

  // The subtitle line is reserved from first paint: it is always present, and every state's copy stays on one line at the minimum window size.
  const subtitle = !installed
    ? "Install the CLI to see your sandboxes"
    : error && sandboxes === null
      ? "Unable to load sandboxes"
      : sandboxes === null
        ? "Reading local sandboxes…"
        : all.length === 0
          ? "No sandboxes yet"
          : `${all.length} ${all.length === 1 ? "sandbox" : "sandboxes"}`;

  // A failed poll arrives without user input, so the notice lives in a slot that is present from first paint. Only a blocking app state keeps the full-page banner, which has no rows to preserve.
  const loadFailed = !!error && sandboxes === null && !daemonRestartRequired;
  const refreshFailed = !!error && sandboxes !== null && !daemonRestartRequired;
  const failure = error?.replace(/^Error: /, "") ?? null;
  const statusNotice = loadFailed
    ? { sentence: "Couldn’t load your sandboxes.", detail: failure }
    : refreshFailed
      ? {
          sentence: "Couldn’t refresh your sandboxes. Showing the last known list.",
          detail: failure,
        }
      : null;
  const hasStatusNotice = statusNotice !== null;

  useLayoutEffect(() => {
    const intent = retryIntent.current;
    if (!intent) return;
    if (hasStatusNotice) {
      const active = document.activeElement;
      if (intent.isConnected && active && active !== document.body && active !== intent) {
        retryIntent.current = null;
      }
      return;
    }
    retryIntent.current = null;
    if (intent.isConnected) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    focusDashboardFallback(focused, list.current);
  }, [focused, hasStatusNotice]);

  useLayoutEffect(() => {
    const intent = restartIntent.current;
    if (!intent) return;
    if (daemonRestartRequired) {
      const active = document.activeElement;
      if (intent.isConnected && active && active !== document.body && active !== intent) {
        restartIntent.current = null;
      }
      return;
    }
    restartIntent.current = null;
    if (intent.isConnected) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    focusDashboardFallback(focused, list.current);
  }, [daemonRestartRequired, focused]);

  // The wide board keeps its inspector column while the list has no row to select, so the list does not narrow when the first read lands. A list with rows that the user filtered away, or closed the inspector on, stays single-column: that is the user's own layout choice.
  const reserveInspector = !compact && (sandboxes === null || all.length === 0);
  const twoColumn = !compact && (!!detail || reserveInspector);

  return (
    <>
      <div className="dashboard" hidden={desktopActive}>
        {!focused && (
          <PageHead
            title="Your sandboxes"
            subtitle={subtitle}
            action={
              (all.length > 0 || !sandboxes || daemonRestartRequired) && (
                <button className="btn primary" onClick={onCreate}>
                  <Icon name="plus" size={18} />
                  <span>Create sandbox</span>
                </button>
              )
            }
          />
        )}
        {daemonRestartRequired && (
          <ErrorBanner
            title="Docker Sandboxes needs to restart."
            actionLabel={restarting ? "Restarting…" : "Restart service"}
            disabled={restarting}
            onAction={(trigger) => {
              restartIntent.current =
                trigger && document.activeElement === trigger ? trigger : null;
              void restartDaemonService();
            }}
          >
            <p>
              The sbx CLI was updated while its background service was still running. Restart the
              service to keep using Sandy. Running sandboxes will be stopped.
            </p>
            {restartError && <p>{restartError}</p>}
          </ErrorBanner>
        )}
        {needsSetup && (
          <div className="banner">
            <strong>Finish setting up Sandy to create sandboxes.</strong>
            <p>Your existing sandboxes are still listed below.</p>
            <button
              className="btn small"
              onClick={() => {
                void openSetupWindow().catch(() => {});
              }}
            >
              Finish setup
            </button>
          </div>
        )}
        <StatusStrip
          detail={statusNotice?.detail}
          actionLabel={statusNotice ? (refreshing ? "Retrying…" : "Try again") : undefined}
          onAction={
            statusNotice
              ? (trigger) => {
                  retryIntent.current =
                    trigger && document.activeElement === trigger ? trigger : null;
                  void refresh();
                }
              : undefined
          }
          disabled={refreshing}
        >
          {statusNotice?.sentence}
        </StatusStrip>
        <div className={`board ${twoColumn ? "" : "no-detail"}`}>
          <div ref={list} hidden={focused}>
            <SandboxList
              sandboxes={sandboxes}
              visible={visible}
              blocked={daemonRestartRequired || loadFailed}
              refreshing={refreshing}
              installed={installed}
              selected={detail?.name ?? null}
              pending={pending}
              search={search}
              onSearch={(value) => {
                setSearch(value);
                setSelected(undefined);
              }}
              filter={filter}
              onFilter={(value) => {
                setFilter(value);
                setSelected(undefined);
              }}
              onRefresh={() => void refresh()}
              onSelect={setSelected}
              method={method}
              onOpen={(sandbox, next) =>
                next
                  ? openConnection(sandbox, next)
                  : void runAction(sandbox.name, "start", "list").catch(() => {})
              }
              onCreate={onCreate}
            />
          </div>
          {detail ? (
            <SandboxInspector
              detail={detail}
              compact={compact}
              pending={detailPending}
              running={detailRunning}
              installed={installed}
              onAction={(action) =>
                void runAction(detail.name, action, "inspector").catch(() => {})
              }
              method={method}
              onOpen={(next) => openConnection(detail, next)}
              onRemove={() => openRemove(detail)}
              onClose={closeDetails}
              onNotice={notify}
            />
          ) : (
            reserveInspector && <SandboxInspectorPlaceholder />
          )}
        </div>
        <ToastHost notice={notice} onDismiss={dismissNotice} />
        {connecting && (method === "opencode" || method === "terminal") && (
          <ConnectDialog
            method={method}
            onSelect={selectMethod}
            key={connecting.name}
            sandbox={all.find((sandbox) => sandbox.name === connecting.name) ?? connecting}
            onOpenTerminal={() => runAction(connecting.name, "terminal")}
            onClose={() => setConnecting(null)}
          />
        )}
        {removing && (
          <RemoveSandboxDialog
            key={removing.name}
            sandbox={all.find((sandbox) => sandbox.name === removing.name) ?? removing}
            onRemoved={() => completeRemoval(removing.name)}
            onClose={() => setRemoving(null)}
          />
        )}
      </div>
      {desktopName && (
        <div hidden={!desktopActive} className={desktopActive ? "pane" : undefined}>
          <Desktop
            key={desktopName}
            name={desktopName}
            active={desktopActive}
            running={!!desktop && stateKind(desktop.state) === "running"}
            onDirty={setDirty}
            onClose={() => {
              setDirty(false);
              onDesktop(null);
              focusListTarget(opener.current);
            }}
          />
        </div>
      )}
    </>
  );
}
