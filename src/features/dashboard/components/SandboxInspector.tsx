import { useLayoutEffect, useRef } from "react";
import { Button } from "../../../common/components/Button";
import type { SandboxInfo } from "../../../domain/sandbox";
import type { ToastNotice } from "../../../common/components/Toast";
import Icon from "../../../common/components/Icon";
import { Avatar } from "../../../common/components/Avatar";
import { Dunes } from "../../../common/components/Dunes";
import { StatePill } from "../../../common/components/StatePill";
import { SandboxActionLabels } from "../sandboxActions";
import type { PendingAction, SandboxAction } from "../sandboxActions";
import { SandboxMcpSection } from "./SandboxMcpSection";
import { ActionGroup } from "../../../common/components/ActionBar";
import { DescriptionList } from "../../../common/components/DescriptionList";
import { Panel } from "../../../common/components/Panel";
import { OpenButton, type Method } from "../../connect";

export function SandboxInspector({
  detail,
  compact,
  pending,
  running,
  installed,
  onAction,
  onOpen,
  method,
  onRemove,
  onClose,
  onNotice,
}: {
  detail: SandboxInfo;
  compact: boolean;
  pending: PendingAction | undefined;
  running: boolean;
  installed: boolean;
  onAction: (action: SandboxAction) => void;
  onOpen: (method: Method) => void;
  method: Method;
  onRemove: () => void;
  onClose: () => void;
  onNotice: (notice: ToastNotice) => void;
}) {
  const busy = !!pending;
  const blocked = busy || !installed;
  const back = useRef<HTMLButtonElement>(null);
  const inspector = useRef<HTMLElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const stop = useRef<HTMLButtonElement>(null);
  const restart = useRef<HTMLButtonElement>(null);
  // Lifecycle actions can replace the focused control once a delayed list read lands. Remember which control started the action so focus can move to its replacement, not a random poll update.
  const focusIntent = useRef<{
    name: string;
    action: SandboxAction;
    element: HTMLButtonElement;
  } | null>(null);
  useLayoutEffect(() => {
    // The panel reuses one scroll container across selections, so each sandbox starts at the top while same-sandbox polling keeps scroll position.
    if (inspector.current) inspector.current.scrollTop = 0;
    if (!compact) return;
    back.current?.focus({ preventScroll: true });
    back.current?.scrollIntoView({ block: "start" });
  }, [compact, detail.name]);
  useLayoutEffect(() => {
    const intent = focusIntent.current;
    if (!intent) return;
    if (intent.name !== detail.name) {
      focusIntent.current = null;
      return;
    }
    const active = document.activeElement;
    // React reuses the first button position for Stop and Remove, so a stopped sandbox can leave focus on the destructive control unless it is moved explicitly to the replacement primary action.
    if (!running && (intent.action === "stop" || intent.action === "restart")) {
      if (!active || active === document.body || active === intent.element) {
        primary.current?.focus({ preventScroll: true });
      }
      focusIntent.current = null;
      return;
    }
    if (active && active !== document.body) {
      if (active !== intent.element) focusIntent.current = null;
      return;
    }
    let target: HTMLButtonElement | null = primary.current;
    if (running) {
      if (intent.action === "restart") target = restart.current ?? primary.current;
      else if (intent.action === "stop") target = stop.current ?? primary.current;
    }
    target?.focus({ preventScroll: true });
    focusIntent.current = null;
  }, [busy, detail, running]);
  const starting = pending?.action === "start" && pending.source === "inspector";
  const stopping = pending?.action === "stop";
  const restarting = pending?.action === "restart";
  const workspaces = detail.workspaces;
  return (
    <Panel
      ref={inspector}
      as="aside"
      className="inspector sticky top-0 max-h-[calc(100dvh-100px)] overflow-y-auto motion-safe:starting:translate-x-2 motion-safe:transition-transform motion-safe:duration-panel motion-safe:ease-enter max-[979px]:static max-[979px]:max-h-none"
      aria-label="Sandbox details"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.currentTarget.querySelector("dialog[open]")) onClose();
      }}
    >
      {compact && (
        <Button
          ref={back}
          variant="text"
          className="inspector-back scroll-mt-6 px-5 py-3 outline-offset-[-4px]"
          onClick={onClose}
        >
          <Icon name="back" size={16} /> All sandboxes
        </Button>
      )}
      <Dunes awake={running} className="max-[979px]:h-16 max-[979px]:[&_.dunes-sun]:left-[75%] max-[979px]:[&_.dunes-sun]:top-[7px] max-[979px]:[&_.dunes-sun]:size-8" />
      <div className="inshead [--inshead-avatar:52px] relative flex flex-wrap items-center justify-between gap-2 pl-[calc(20px+var(--inshead-avatar)+8px)] pr-5 pt-2.5 [&_.avatar]:absolute [&_.avatar]:left-5 [&_.avatar]:top-[calc(var(--inshead-avatar)/-2)] [&_.avatar]:size-[var(--inshead-avatar)] [&_.avatar]:rounded-window [&_.avatar]:border-4 [&_.avatar]:border-surface [&_.avatar_svg]:size-[23px] motion-safe:[&_.avatar]:transition-transform motion-safe:[&_.avatar]:duration-panel motion-safe:[&_.avatar]:ease-enter motion-safe:[&_.avatar]:starting:scale-85">
        {!compact && (
          <Button
            variant="icon"
            className="insclose absolute right-2 top-[-84px] text-ink"
            aria-label="Close sandbox details"
            title="Close sandbox details"
            onClick={onClose}
          >
            <Icon name="close" size={16} />
          </Button>
        )}
        <Avatar key={detail.name} name={detail.name} />
        <h2 title={detail.name} className="min-w-0 flex-1 truncate text-[21px]">
          {detail.name}
        </h2>
        <StatePill state={detail.state} className="shrink-0" />
      </div>
      <div
        className="insbody px-5 pb-5 pt-[18px] max-[979px]:flex max-[979px]:flex-wrap max-[979px]:gap-2 [&>.open-split]:mb-2 [&>.open-split]:w-full max-[979px]:[&>.open-split]:mb-0 max-[979px]:[&>.open-split]:flex-[1_1_160px]"
        aria-busy={busy}
      >
        <OpenButton
          ref={primary}
          name={detail.name}
          disabled={blocked}
          method={running ? method : null}
          starting={starting}
          onOpen={onOpen}
          onStart={(event) => {
            if (document.activeElement === event.currentTarget) {
              focusIntent.current = {
                name: detail.name,
                action: "start",
                element: event.currentTarget,
              };
            }
            onAction("start");
          }}
        />
        <ActionGroup className="grid grid-cols-2 max-[979px]:flex-[1_1_200px] [&_.btn.danger]:col-span-full [&_.btn]:whitespace-normal [&_.btn]:px-2">
          {running ? (
            <>
              <Button
                ref={stop}
                busy={stopping}
                aria-disabled={blocked || undefined}
                onClick={(event) => {
                  focusIntent.current =
                    document.activeElement === event.currentTarget
                      ? { name: detail.name, action: "stop", element: event.currentTarget }
                      : null;
                  onAction("stop");
                }}
              >
                {!stopping && <Icon name="stop" size={14} />}
                {stopping ? SandboxActionLabels.stop : "Stop"}
              </Button>
              <Button
                ref={restart}
                busy={restarting}
                aria-disabled={blocked || undefined}
                onClick={(event) => {
                  focusIntent.current =
                    document.activeElement === event.currentTarget
                      ? { name: detail.name, action: "restart", element: event.currentTarget }
                      : null;
                  onAction("restart");
                }}
              >
                {!restarting && <Icon name="refresh" size={14} />}
                {restarting ? SandboxActionLabels.restart : "Restart"}
              </Button>
            </>
          ) : (
            <Button
              variant="danger"
              aria-disabled={blocked || undefined}
              onClick={onRemove}
            >
              <Icon name="trash" size={14} />
              Remove
            </Button>
          )}
        </ActionGroup>
        <DescriptionList className="inspector-details mt-5 grid-cols-[auto_minmax(0,1fr)] gap-x-[14px] gap-y-2.5 border-t border-line pt-4 text-label max-[979px]:mt-2 max-[979px]:w-full">
          <dt>Agent</dt>
          <dd>{detail.agent || "Not reported"}</dd>
          <dt>{workspaces.length > 1 ? "Workspaces" : "Workspace"}</dt>
          <dd>
            {workspaces.length ? (
              <ul className="inspector-workspaces m-0 flex list-none flex-col gap-0.5 p-0">
                {workspaces.map((path, index) => (
                  <li key={`${path}-${index}`}>
                    <code className="block truncate" title={path}>
                      {path}
                    </code>
                  </li>
                ))}
              </ul>
            ) : (
              <code>None (mountless)</code>
            )}
          </dd>
        </DescriptionList>
        <SandboxMcpSection
          key={detail.name}
          sandbox={detail.name}
          running={running}
          installed={installed}
          onNotice={onNotice}
        />
      </div>
      <div className="boundary-note relative border-t border-line bg-surface-soft py-4 pl-[46px] pr-5 text-body-sm text-muted [&_strong]:mb-1 [&_strong]:block [&_strong]:font-semibold [&_strong]:text-ink [&_svg]:absolute [&_svg]:left-5 [&_svg]:top-[18px]">
        <Icon name={workspaces.length ? "folder" : "box"} size={17} />
        <strong>
          {workspaces.length > 1
            ? "These folders are shared with your host"
            : workspaces.length
              ? "This folder is shared with your host"
              : "Files stay in this sandbox"}
        </strong>
        {workspaces.length
          ? "Agent edits change the files on your computer directly."
          : "Stopping keeps internal files. Removing the sandbox deletes them, apart from shared folders and persistent kit volumes."}
      </div>
    </Panel>
  );
}
