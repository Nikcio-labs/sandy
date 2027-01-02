import { Badge } from "../common/components/Badge";
import { getCurrentWindow } from "../common/platform";
import type { IconName } from "../common/components/Icon";
import Icon from "../common/components/Icon";
import logo from "../assets/logo.png";
import { useAppVersion } from "../common/hooks/useAppVersion";
import { useRailSlotTarget } from "../common/components/RailSlot";
import { useUpdateProbe } from "../features/updates";
import { cn } from "../common/lib/cn";

export type View = "sandboxes" | "templates" | "mcp" | "settings";

const primaryNavigation: {
  id: View;
  icon: IconName;
  label: string;
}[] = [
  { id: "sandboxes", icon: "box", label: "Sandboxes" },
  { id: "templates", icon: "template", label: "Templates" },
  { id: "mcp", icon: "mcp", label: "MCP servers" },
];

const settingsNavigation: {
  id: View;
  icon: IconName;
  label: string;
} = { id: "settings", icon: "settings", label: "Settings" };

function WindowControls() {
  const window = getCurrentWindow();
  const controls: { label: string; action: () => void; icon: React.ReactNode }[] = [
    {
      label: "Minimize window",
      action: () => {
        void window.minimize().catch(() => {});
      },
      icon: <span className="wincontrol-minimize block h-[1px] w-[9px] rounded-[1px] bg-current" />,
    },
    {
      label: "Maximize or restore window",
      action: () => {
        void window.toggleMaximize().catch(() => {});
      },
      icon: (
        <span className="wincontrol-maximize block size-[9px] rounded-[2px] border-[1.25px] border-current" />
      ),
    },
    {
      label: "Close window",
      action: () => {
        void window.close().catch(() => {});
      },
      icon: <Icon name="close" size={12} className="size-3" />,
    },
  ];

  return (
    <div className="wincontrols ml-auto flex shrink-0 gap-0 self-stretch">
      {controls.map((control) => (
        <button
          key={control.label}
          type="button"
          aria-label={control.label}
          onClick={control.action}
          className="grid h-full w-10 place-items-center rounded-none border-0 bg-transparent p-0 text-faint transition-[background-color,color] duration-hover ease-hover hover:bg-surface-sunken hover:text-ink last:hover:bg-red-soft last:hover:text-red max-[979px]:w-9 [@media(max-height:660px)]:w-9"
        >
          {control.icon}
        </button>
      ))}
    </div>
  );
}

export function Titlebar() {
  return (
    <header
      className="titlebar flex h-10 shrink-0 items-center bg-paper max-[979px]:h-9 [@media(max-height:660px)]:h-9"
      data-tauri-drag-region="deep"
    >
      <div className="titlebrand flex h-full w-[var(--rail-width)] shrink-0 items-center gap-2 border-r border-line bg-rail pl-5 font-display text-subhead font-bold tracking-[-0.5px] max-[979px]:justify-center max-[979px]:p-0 max-[979px]:[&_span]:hidden">
        <img src={logo} alt="" className="size-[22px]" />
        <span>Sandy</span>
      </div>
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
  const setRailSlot = useRailSlotTarget();

  const renderNavButton = (item: { id: View; icon: IconName; label: string }) => {
    const active = view === item.id;
    const name =
      item.id === "sandboxes" && count !== null
        ? `${item.label}, ${count} sandboxes`
        : item.label;
    return (
      <button
        key={item.id}
        className={cn(
          "rail-nav-btn flex w-full items-center gap-3 rounded-lg border-0 bg-transparent px-3 py-[11px] text-left text-label font-mid text-muted hover:not-disabled:not-aria-[current]:bg-surface-soft hover:not-disabled:not-aria-[current]:text-ink aria-[current=page]:bg-surface aria-[current=page]:text-ink aria-[current=page]:shadow-panel aria-[current=page]:[&_svg]:text-brand max-[1199px]:gap-2 max-[1199px]:px-[9px] max-[979px]:justify-center max-[979px]:p-[11px] max-[979px]:[&_span]:hidden [&_svg]:size-[19px] [&_svg]:shrink-0",
          item.id === "settings" && "navsettings mt-auto",
        )}
        aria-current={active ? "page" : undefined}
        title={item.label}
        aria-label={name}
        disabled={busy}
        onClick={() => onNavigate(item.id)}
      >
        <Icon name={item.icon} />
        <span>{item.label}</span>
        {item.id === "sandboxes" && count !== null && (
          <>
            {" "}
            <Badge className="railcount ml-auto bg-transparent p-0 text-meta">{count}</Badge>
          </>
        )}
      </button>
    );
  };

  return (
    <aside
      className="rail flex flex-col gap-1.5 overflow-y-auto border-r border-line bg-rail px-3 pb-[18px] pt-6 has-[>.rail-slot:not(:empty)]:gap-0 has-[>.rail-slot:not(:empty)]:overflow-hidden has-[>.rail-slot:not(:empty)]:p-0 has-[>.rail-slot:not(:empty)]:[&>:not(.rail-slot)]:hidden max-[979px]:px-[5px] max-[979px]:py-[17px]"
      aria-label="App navigation"
    >
      <nav className="railnav contents" aria-label="Primary navigation">
        {primaryNavigation.map(renderNavButton)}
      </nav>
      <div
        className="rail-slot flex min-h-0 flex-1 flex-col empty:hidden max-[979px]:hidden"
        ref={setRailSlot}
      />
      {renderNavButton(settingsNavigation)}
      <div className="railfoot [--railfoot-row:36px] flex min-h-[calc(var(--railfoot-row)+1px)] items-center border-t border-line p-0 text-body-sm text-muted max-[979px]:border-t-transparent max-[979px]:text-center max-[979px]:has-[.railversion-link]:border-t-line">
        {version &&
          (update ? (
            <button
              type="button"
              className="railversion railversion-link flex min-h-[var(--railfoot-row)] w-full items-center gap-2 rounded-sm border-0 bg-transparent px-2.5 py-2 text-left text-meta font-medium tabular-nums text-brand-dark hover:not-disabled:bg-brand-soft hover:not-disabled:underline max-[979px]:justify-center max-[979px]:px-0 max-[979px]:py-2.5 max-[979px]:[&_span]:hidden"
              aria-label={`v${version}, update available. Open Settings to update.`}
              title="Open Settings to update Sandy"
              disabled={busy}
              onClick={onShowUpdates}
            >
              <span>v{version}</span>
              <Icon name="update" size={13} className="railupdate shrink-0 text-brand" />
            </button>
          ) : (
            <span className="railversion flex min-h-[var(--railfoot-row)] w-full items-center gap-2 px-2.5 py-2 text-meta tabular-nums text-faint max-[979px]:hidden">
              v{version}
            </span>
          ))}
      </div>
    </aside>
  );
}
