import { useState } from "react";
import { Rail, Titlebar } from "./app/AppShell";
import type { View } from "./app/AppShell";
import BootSplash from "./common/components/BootSplash";
import { CreateDialog } from "./features/create";
import { SandboxesPage } from "./features/dashboard";
import { McpServersPage } from "./features/mcp";
import { SettingsPage } from "./features/settings";
import { useSetup, ClipboardPasteTip, isSetupComplete } from "./features/setup";
import { TemplatesPage } from "./features/templates";
import { UpdateProvider } from "./features/updates";

export default function App() {
  const [view, setView] = useState<View>("sandboxes");
  // The create wizard is a modal dialog over the current page. Edit mode
  // targets one saved template per visit.
  const [createDialog, setCreateDialog] = useState<{ templateId?: string } | null>(null);
  // Bumped when the wizard saves a template: the page under the modal stays
  // mounted, so it only reloads when told the saved set changed.
  const [templatesRevision, setTemplatesRevision] = useState(0);
  const [count, setCount] = useState<number | null>(null);
  // A sandbox launched elsewhere (e.g. from Templates) that the dashboard
  // should select and inspect once its list load reports it.
  const [pendingSelection, setPendingSelection] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Opening Settings normally preserves its nested pane. The rail's update
  // shortcut must always land on the Updates card, so it requests the home view.
  const [settingsHomeRequest, setSettingsHomeRequest] = useState(0);
  const { status, statusError, loading, checkSetup } = useSetup({
    onNeedsSettings: () => setView("settings"),
  });
  const setupReady = isSetupComplete(status);

  const focusMain = () => {
    document.getElementById("main-content")?.focus();
  };

  const showUpdates = () => {
    setSettingsHomeRequest((request) => request + 1);
    setView("settings");
  };

  const showLaunchedSandbox = (sandbox: string) => {
    setPendingSelection(sandbox);
    setView("sandboxes");
    setCreateDialog(null);
  };

  if (loading) {
    return <BootSplash />;
  }

  return (
    <UpdateProvider>
      <div className="shell">
        <Titlebar
          view={createDialog ? (createDialog.templateId ? "edit-template" : "create") : view}
        />
        <div className="app">
          <Rail
            view={view}
            busy={busy}
            count={count}
            onNavigate={setView}
            onShowUpdates={showUpdates}
          />
          <main className="main" id="main-content" tabIndex={-1}>
            {view === "sandboxes" && (
              <SandboxesPage
                status={status}
                pendingSelection={pendingSelection}
                onPendingSelectionHandled={() => setPendingSelection(null)}
                onCreate={() => setCreateDialog({})}
                onCount={setCount}
              />
            )}
            {view === "templates" && (
              <TemplatesPage
                onCreate={() => setCreateDialog({})}
                onEdit={(templateId) => setCreateDialog({ templateId })}
                onBusyChange={setBusy}
                revision={templatesRevision}
                onLaunched={showLaunchedSandbox}
              />
            )}
            {view === "mcp" && <McpServersPage />}
            <div hidden={view !== "settings"} className="pagehost">
              <SettingsPage
                status={status}
                statusError={statusError}
                busy={busy}
                active={view === "settings"}
                homeRequest={settingsHomeRequest}
                onCheckSetup={checkSetup}
              />
            </div>
          </main>
        </div>
        <ClipboardPasteTip
          setupReady={setupReady}
          imagePasteOn={status?.imagePasteOn ?? null}
          onOpenSettings={() => {
            setView("settings");
            window.requestAnimationFrame(focusMain);
          }}
          onDismissed={focusMain}
        />
        {createDialog && (
          <CreateDialog
            creatingTemplate={view === "templates"}
            key={createDialog.templateId ?? "create"}
            templateId={createDialog.templateId}
            onBusyChange={setBusy}
            onClose={() => setCreateDialog(null)}
            onSaved={() => setTemplatesRevision((revision) => revision + 1)}
            onLaunched={showLaunchedSandbox}
          />
        )}
      </div>
    </UpdateProvider>
  );
}
