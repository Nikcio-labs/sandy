import { useEffect, useState } from "react";
import type { SandboxInfo, SetupStatus } from "../../../domain/sandbox";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { ToastHost } from "../../../common/components/Toast";
import { SandboxList } from "./SandboxList";
import { SandboxInspector } from "./SandboxInspector";
import { RemoveSandboxDialog } from "./RemoveSandboxDialog";
import type { ActionSource } from "../sandboxActions";
import { stateKind } from "../../../common/lib/sandboxState";
import { useSandboxDashboard } from "../hooks/useSandboxDashboard";
import { openSetupWindow, restartDaemon } from "../../../domain/sandbox";
import { ConnectDialog } from "../../connect";
import { PageHead } from "../../../common/components/PageHead";

export interface SandboxesPageProps {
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
  status,
  onCheckSetup,
  pendingSelection,
  onPendingSelectionHandled,
  onCreate,
  onCount,
}: SandboxesPageProps) {
  // undefined means no choice has been made yet; null is a deliberate
  // deselect and must survive polling refreshes.
  const [selected, setSelected] = useState<string | null | undefined>(undefined);
  const [connecting, setConnecting] = useState<SandboxInfo | null>(null);
  const [removing, setRemoving] = useState<SandboxInfo | null>(null);
  const [search, setSearch] = useState("");
  const [restarting, setRestarting] = useState(false);
  const [restartError, setRestartError] = useState<string | null>(null);
  const installed = !!status?.sbxInstalled;
  const daemonRestartRequired = status?.daemonRestartRequired === true;
  const {
    sandboxes,
    error,
    refreshing,
    pending,
    notice,
    dismissNotice,
    refresh,
    runAction,
    isActionInFlight,
  } = useSandboxDashboard({ installed, onCount });

  useEffect(() => {
    // Keep the selection on a sandbox that still exists after a refresh, but
    // only while no explicit user choice (or a deliberate deselect) is in
    // force; polling must not reopen the inspector after "Close".
    if (sandboxes === null) return;
    setSelected((current) => {
      if (current === null) return null;
      if (current !== undefined && sandboxes.some((item) => item.name === current)) {
        return current;
      }
      return sandboxes[0]?.name ?? null;
    });
  }, [sandboxes]);

  // A launch handed off from another page selects the new sandbox as soon as
  // the list confirms it exists — never assume state the CLI has not reported.
  useEffect(() => {
    if (!pendingSelection) return;
    if ((sandboxes ?? []).some((item) => item.name === pendingSelection)) {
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
        setRestartError("Docker Sandboxes restarted, but Sandy could not confirm the new version. Try again.");
        return;
      }
      if (next.daemonRestartRequired) {
        setRestartError("Docker Sandboxes is still running the previous version. Restart it again.");
        return;
      }
      // The list request that failed during the mismatch is stale; load it
      // now instead of waiting for the next poll.
      await refresh();
    } catch (failure) {
      setRestartError(String(failure));
    } finally {
      setRestarting(false);
    }
  };

  const selectSandbox = (name: string | null) => {
    setSelected(name);
  };

  const openConnection = (sandbox: SandboxInfo) => {
    if (isActionInFlight(sandbox.name)) return;
    selectSandbox(sandbox.name);
    setConnecting(sandbox);
  };

  const openRemove = (sandbox: SandboxInfo) => {
    if (isActionInFlight(sandbox.name)) return;
    selectSandbox(sandbox.name);
    setRemoving(sandbox);
  };

  const runPrimaryAction = (sandbox: SandboxInfo, source: ActionSource) => {
    if (stateKind(sandbox.state) === "running") {
      openConnection(sandbox);
    } else {
      void runAction(sandbox.name, "start", source).catch(() => {});
    }
  };

  const all = sandboxes ?? [];
  const visible = all.filter((sandbox) =>
    `${sandbox.name} ${sandbox.agent} ${sandbox.workspace}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const detail = all.find((sandbox) => sandbox.name === selected) ?? null;
  const detailPending = detail ? pending.get(detail.name) : undefined;
  const detailRunning = detail !== null && stateKind(detail.state) === "running";
  const needsSetup =
    status !== null && [status.sbxInstalled, status.signedIn].some((value) => value === false);

  const running = all.filter((sandbox) => stateKind(sandbox.state) === "running").length;
  const stopped = all.filter((sandbox) => stateKind(sandbox.state) === "stopped").length;
  const inactive = all.length - running - stopped;
  const subtitle = !installed
    ? "Install the CLI to see your sandboxes"
    : error && sandboxes === null
      ? "Unable to load sandboxes"
      : sandboxes === null
        ? "Reading local sandboxes…"
        : `${running} running · ${stopped} stopped${inactive ? ` · ${inactive} inactive` : ""} · on this computer`;

  return (
    <div>
      <PageHead
        title="Your sandboxes"
        subtitle={subtitle}
        action={
          <button className="btn primary" onClick={onCreate}>
            <Icon name="create" size={16} />
            <span>Create sandbox</span>
          </button>
        }
      />
      {daemonRestartRequired && (
        <ErrorBanner
          title="Docker Sandboxes needs to restart."
          actionLabel={restarting ? "Restarting…" : "Restart service"}
          disabled={restarting}
          onAction={() => void restartDaemonService()}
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
      <div className={`board ${detail ? "" : "no-detail"}`}>
        <div>
          <SandboxList
            sandboxes={sandboxes}
            visible={visible}
            error={daemonRestartRequired ? null : error}
            blocked={daemonRestartRequired}
            refreshing={refreshing}
            installed={installed}
            selected={selected ?? null}
            pending={pending}
            search={search}
            onSearch={setSearch}
            onRefresh={() => void refresh()}
            onSelect={selectSandbox}
            onOpen={(sandbox) => runPrimaryAction(sandbox, "list")}
            onCreate={onCreate}
          />
        </div>
        {detail && (
          <SandboxInspector
            detail={detail}
            pending={detailPending}
            running={detailRunning}
            installed={installed}
            onAction={(action) => void runAction(detail.name, action, "inspector").catch(() => {})}
            onOpen={() => runPrimaryAction(detail, "inspector")}
            onRemove={() => openRemove(detail)}
            onClose={() => selectSandbox(null)}
          />
        )}
      </div>
      <ToastHost notice={notice} onDismiss={dismissNotice} />
      {connecting && (
        <ConnectDialog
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
          onRemoved={() => selectSandbox(null)}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}
