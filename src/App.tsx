import { useRef, useState } from "react";
import { Rail, Titlebar } from "./app/AppShell";
import type { View } from "./app/AppShell";
import BootSplash from "./common/components/BootSplash";
import { RailSlotProvider } from "./common/components/RailSlot";
import type { SavedTemplate } from "./domain/templates";
import { CreatePage } from "./features/create";
import { SandboxesPage } from "./features/dashboard";
import { McpServersPage } from "./features/mcp";
import { SettingsPage } from "./features/settings";
import { useSetup, ClipboardPasteTip, isSetupComplete } from "./features/setup";
import { TemplatesPage, LaunchPage } from "./features/templates";
import { UpdateProvider } from "./features/updates";

export default function App() {
  const [view, setView] = useState<View>("sandboxes");
  const [desktopName, setDesktopName] = useState<string | null>(null);
  const templateLeaveGuard = useRef<((leave: () => void) => void) | null>(null);
  const requestLeave = (leave: () => void) => {
    if (templateLeaveGuard.current) templateLeaveGuard.current(leave);
    else leave();
  };
  // The create wizard opens as a full-height pane inside main. Edit mode targets one saved template per visit.
  const [createPane, setCreatePane] = useState<{ templateId?: string } | null>(null);
  // The launch pane mirrors the wizard's full-pane launch screen; it is a sibling of Templates so Back returns to the list or its open detail pane.
  const [launchPane, setLaunchPane] = useState<SavedTemplate | null>(null);
  // Bumped when the wizard saves a template: the underlying page stays mounted while hidden, so it only reloads when told the saved set changed.
  const [templatesRevision, setTemplatesRevision] = useState(0);
  const [count, setCount] = useState<number | null>(null);
  // A sandbox launched elsewhere (e.g. from Templates) that the dashboard should select and inspect once its list load reports it.
  const [pendingSelection, setPendingSelection] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Opening Settings normally preserves its nested pane. The rail's update shortcut must always land on the Updates card, so it requests the home view.
  const [settingsHomeRequest, setSettingsHomeRequest] = useState(0);
  const { status, statusError, loading, checkSetup } = useSetup({
    onNeedsSettings: () => requestLeave(() => setView("settings")),
  });
  const setupReady = isSetupComplete(status);

  const focusMain = () => {
    document.getElementById("main-content")?.focus();
  };

  const navigate = (nextView: View) => {
    setCreatePane(null);
    setLaunchPane(null);
    setView(nextView);
  };

  const showUpdates = () => {
    setCreatePane(null);
    setLaunchPane(null);
    setSettingsHomeRequest((request) => request + 1);
    setView("settings");
  };

  const showLaunchedSandbox = (sandbox: string) => {
    setPendingSelection(sandbox);
    setView("sandboxes");
    setCreatePane(null);
    setLaunchPane(null);
  };

  if (loading) {
    return <BootSplash />;
  }

  return (
    <UpdateProvider>
      <RailSlotProvider>
        <div className="shell">
          <Titlebar />
          <div className="app">
            <Rail
              view={view}
              desktopName={desktopName}
              busy={busy}
              count={count}
              onNavigate={(next) => requestLeave(() => navigate(next))}
              onShowUpdates={() => requestLeave(showUpdates)}
            />
            <main className="main" id="main-content" tabIndex={-1}>
              {(view === "sandboxes" || desktopName) && (
                <div
                  className={view === "desktop" ? "pane-open" : undefined}
                  hidden={createPane !== null || (view !== "desktop" && view !== "sandboxes")}
                >
                  <SandboxesPage
                    desktopName={desktopName}
                    desktopActive={view === "desktop"}
                    onDesktop={(name) => {
                      setDesktopName(name);
                      navigate(name ? "desktop" : "sandboxes");
                    }}
                    status={status}
                    onCheckSetup={checkSetup}
                    pendingSelection={pendingSelection}
                    onPendingSelectionHandled={() => setPendingSelection(null)}
                    onCreate={() => setCreatePane({})}
                    onCount={setCount}
                  />
                </div>
              )}
              {view === "templates" && (
                <div hidden={createPane !== null || launchPane !== null} className="pagehost">
                  <TemplatesPage
                    leaveGuard={templateLeaveGuard}
                    active={createPane === null && launchPane === null}
                    onCreate={() => setCreatePane({})}
                    onEdit={(templateId) => setCreatePane({ templateId })}
                    onLaunch={setLaunchPane}
                    revision={templatesRevision}
                  />
                </div>
              )}
              {view === "mcp" && <McpServersPage />}
              <div
                hidden={view !== "settings" || createPane !== null || launchPane !== null}
                className="pagehost"
              >
                <SettingsPage
                  status={status}
                  statusError={statusError}
                  busy={busy}
                  active={view === "settings" && createPane === null && launchPane === null}
                  homeRequest={settingsHomeRequest}
                  onCheckSetup={checkSetup}
                />
              </div>
              {createPane && (
                <div className="pane-open">
                  <CreatePage
                    creatingTemplate={view === "templates"}
                    backLabel={view === "templates" ? "Templates" : "Sandboxes"}
                    key={createPane.templateId ?? "create"}
                    templateId={createPane.templateId}
                    onBusyChange={setBusy}
                    onClose={() => {
                      setCreatePane(null);
                      window.requestAnimationFrame(focusMain);
                    }}
                    onSaved={() => setTemplatesRevision((revision) => revision + 1)}
                    onLaunched={showLaunchedSandbox}
                  />
                </div>
              )}
              {launchPane && (
                <div className="pane-open">
                  <LaunchPage
                    key={launchPane.id}
                    template={launchPane}
                    onBusyChange={setBusy}
                    onLaunched={showLaunchedSandbox}
                    onClose={() => {
                      setLaunchPane(null);
                      window.requestAnimationFrame(focusMain);
                    }}
                  />
                </div>
              )}
            </main>
          </div>
          <ClipboardPasteTip
            setupReady={setupReady}
            imagePasteOn={status?.imagePasteOn ?? null}
            onOpenSettings={() =>
              requestLeave(() => {
                setCreatePane(null);
                setLaunchPane(null);
                setView("settings");
                window.requestAnimationFrame(focusMain);
              })
            }
            onDismissed={focusMain}
          />
        </div>
      </RailSlotProvider>
    </UpdateProvider>
  );
}
