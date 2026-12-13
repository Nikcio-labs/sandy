import { useState } from "react";
import type { SetupStatus } from "../../../domain/sandbox";
import Icon from "../../../common/components/Icon";
import { Pane } from "../../../common/components/Pane";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import Providers from "./Providers";
import Advanced from "./Advanced";
import { Updates } from "../../updates";
import SandboxSettings from "./SandboxSettings";
import Secrets from "./Secrets";
import { PageHead } from "../../../common/components/PageHead";
import "./SettingsPage.css";

export interface SettingsPageProps {
  status: SetupStatus | null;
  statusError: string | null;
  busy: boolean;
  /** Whether Settings is the visible page (cards only load when active). */
  active: boolean;
  /** Increments when another surface asks to show the settings home. */
  homeRequest: number;
  onCheckSetup: () => Promise<SetupStatus | null>;
}

type PaneId = "providers" | "secrets" | "sandbox" | "advanced";

const PANES: {
  id: PaneId;
  icon: "kit" | "key" | "settings" | "terminal";
  label: string;
  description: string;
}[] = [
  {
    id: "providers",
    icon: "kit",
    label: "Kit providers",
    description: "Choose sources for agents and tools",
  },
  {
    id: "secrets",
    icon: "key",
    label: "Secrets",
    description: "Manage credentials by sandbox or globally",
  },
  {
    id: "sandbox",
    icon: "settings",
    label: "Sandbox settings",
    description: "Change CLI preferences and defaults",
  },
  {
    id: "advanced",
    icon: "terminal",
    label: "Advanced",
    description: "Inspect errors and the diagnostic log",
  },
];

/**
 * The Settings area: updates and nested panes (home list → back-navigated
 * pane). First-run setup lives in its own window; the setup lifecycle stays
 * in the setup feature and reaches this page through props.
 */
export default function SettingsPage({
  status,
  statusError,
  busy,
  active,
  homeRequest,
  onCheckSetup,
}: SettingsPageProps) {
  const [pane, setPane] = useState<PaneId | null>(null);
  const [handledHomeRequest, setHandledHomeRequest] = useState(homeRequest);
  // The rail's update shortcut asks for the home view even when a pane is open.
  if (homeRequest !== handledHomeRequest) {
    setHandledHomeRequest(homeRequest);
    if (pane !== null) setPane(null);
  }
  // A hidden pane would keep .main in its pane layout, clipping the visible page.
  if (!active && pane !== null) setPane(null);

  const paneMeta = PANES.find((item) => item.id === pane) ?? null;

  return (
    <div className={`settingshome ${paneMeta ? "pane-open" : ""}`}>
      {paneMeta ? (
        <Pane
          label={paneMeta.label}
          backLabel="Settings"
          onBack={() => {
            setPane(null);
            requestAnimationFrame(() =>
              document.getElementById(`settings-${paneMeta.id}`)?.focus(),
            );
          }}
        >
          {pane === "providers" && <Providers disabled={busy} />}
          {pane === "secrets" && <Secrets />}
          {pane === "sandbox" && <SandboxSettings />}
          {pane === "advanced" && <Advanced />}
        </Pane>
      ) : (
        <>
          <PageHead title="Settings" />
          {statusError && (
            <ErrorBanner
              title="We couldn’t check your setup."
              actionLabel="Try again"
              disabled={busy}
              onAction={() => void onCheckSetup()}
            >
              <p>{statusError}</p>
            </ErrorBanner>
          )}
          {!!status?.issues?.length && (
            <ErrorBanner
              role="status"
              title="Some setup checks are temporarily unavailable."
              actionLabel="Check again"
              disabled={busy}
              onAction={() => void onCheckSetup()}
            >
              <p>{status.issues.join("\n")}</p>
            </ErrorBanner>
          )}
          {active && (
            <div className="panel settings-stack">
              <Updates />
              <div className="settingslinks" role="group" aria-label="Settings sections">
                {PANES.map((item) => (
                  <button
                    key={item.id}
                    id={`settings-${item.id}`}
                    type="button"
                    className="linkrow"
                    onClick={() => setPane(item.id)}
                  >
                    <Icon name={item.icon} size={20} />
                    <span>
                      <strong>{item.label}</strong>
                      <small>{item.description}</small>
                    </span>
                    <Icon name="chevron-right" size={16} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
