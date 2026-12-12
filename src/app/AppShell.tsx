import { getCurrentWindow } from "../common/platform";
import type { IconName } from "../common/components/Icon";
import Icon from "../common/components/Icon";
import logo from "../assets/logo.png";
import { useAppVersion } from "../common/hooks/useAppVersion";
import { useUpdateProbe } from "../features/updates";
import "./AppShell.css";

export type View = "sandboxes" | "templates" | "mcp" | "settings";

const navigation: {
  id: View;
  icon: IconName;
  label: string;
}[] = [
  { id: "sandboxes", icon: "box", label: "Sandboxes" },
  { id: "templates", icon: "template", label: "Templates" },
  { id: "mcp", icon: "code", label: "MCP servers" },
  { id: "settings", icon: "settings", label: "Settings" },
];

const titles: Record<View | "create" | "edit-template", string> = {
  sandboxes: "Your sandboxes",
  templates: "Templates",
  mcp: "MCP servers",
  settings: "Settings",
  create: "Create a sandbox",
  "edit-template": "Edit template",
};

/**
 * The window has no OS decorations, so the custom buttons must cover
 * minimize, maximize-restore, and close. Without OS decorations there is
 * no native close-requested flow to interrupt, so closing directly is the
 * whole behavior; nothing in the app listens for close requests.
 */
function WindowControls() {
  const window = getCurrentWindow();
  // Rejections only occur if the capability grants are removed; they are
  // swallowed to avoid unhandled rejections, matching the splash close in
  // App.tsx.
  const controls: { label: string; action: () => void; icon: React.ReactNode }[] = [
    {
      label: "Minimize window",
      action: () => {
        void window.minimize().catch(() => {});
      },
      icon: <span className="wincontrol-minimize" />,
    },
    {
      label: "Maximize or restore window",
      action: () => {
        void window.toggleMaximize().catch(() => {});
      },
      icon: <span className="wincontrol-maximize" />,
    },
    {
      label: "Close window",
      action: () => {
        void window.close().catch(() => {});
      },
      icon: <Icon name="close" size={16} />,
    },
  ];

  return (
    <div className="wincontrols">
      {controls.map((control) => (
        <button
          key={control.label}
          type="button"
          aria-label={control.label}
          onClick={control.action}
        >
          {control.icon}
        </button>
      ))}
    </div>
  );
}

/** Title-bar label: pages, plus the modal wizard states layered over them. */
export type TitleView = View | "create" | "edit-template";

export function Titlebar({ view }: { view: TitleView }) {
  return (
    // Draggable title bar. The "deep" value makes every non-interactive part
    // of the subtree draggable; interactive children (buttons) stay clickable
    // and double-click on the bar still toggles maximize (Tauri drag-region
    // script). Elements carrying the attribute must remain hit-testable, so
    // the bar itself never sets pointer-events: none.
    <header className="titlebar" data-tauri-drag-region="deep">
      <div className="titlebrand">
        <img src={logo} alt="" />
        <span>Sandy</span>
      </div>
      <span className="wintitle" aria-hidden="true">
        {titles[view]}
      </span>
      <WindowControls />
    </header>
  );
}

export function Rail({
  view,
  busy,
  count,
  onNavigate,
  onShowUpdates,
}: {
  view: View;
  busy: boolean;
  count: number | null;
  onNavigate: (view: View) => void;
  onShowUpdates: () => void;
}) {
  const version = useAppVersion();
  const update = useUpdateProbe();

  return (
    <aside className="rail" aria-label="App navigation">
      <nav className="railnav">
        {navigation.map((item) => {
          const active = view === item.id;
          // The name must contain the button's rendered text, count badge
          // included — an accessible name that omits visible text is worse
          // than none for speech-interaction users.
          const name =
            item.id === "sandboxes" && count !== null
              ? `${item.label}, ${count} sandboxes`
              : item.label;
          return (
            <button
              key={item.id}
              className={item.id === "settings" ? "navsettings" : undefined}
              aria-current={active ? "page" : undefined}
              aria-label={name}
              disabled={busy}
              onClick={() => onNavigate(item.id)}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.id === "sandboxes" && count !== null && (
                // Without the separating space the rendered text is
                // "Sandboxes2", one token the accessible name cannot match.
                <>
                  {" "}
                  <span className="badge railcount">{count}</span>
                </>
              )}
            </button>
          );
        })}
      </nav>
      <div className="railfoot">
        {version &&
          (update ? (
            <button
              type="button"
              className="railversion railversion-link"
              aria-label={`v${version}, update available. Open Settings to update.`}
              title="Open Settings to update Sandy"
              disabled={busy}
              onClick={onShowUpdates}
            >
              <span>v{version}</span>
              <Icon name="update" size={13} className="railupdate" />
            </button>
          ) : (
            <span className="railversion">v{version}</span>
          ))}
      </div>
    </aside>
  );
}
