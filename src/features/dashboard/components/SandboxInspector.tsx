import { useLayoutEffect, useRef } from "react";
import type { SandboxInfo } from "../../../domain/sandbox";
import type { ToastNotice } from "../../../common/components/Toast";
import Icon from "../../../common/components/Icon";
import { Avatar } from "../../../common/components/Avatar";
import { Dunes } from "../../../common/components/Dunes";
import { StatePill } from "../../../common/components/StatePill";
import { SandboxActionLabels } from "../sandboxActions";
import type { PendingAction, SandboxAction } from "../sandboxActions";
import { SandboxMcpSection } from "./SandboxMcpSection";
import "./SandboxInspector.css";

export function SandboxInspector({
  detail,
  compact,
  pending,
  running,
  installed,
  onAction,
  onOpen,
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
  onOpen: () => void;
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
    // The panel reuses one scroll container across selections, so each sandbox starts at the top; polling replaces `detail` for the same sandbox and must keep the reader's place.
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
  // The spinner lives only in the button the user pressed; in-flight buttons use aria-disabled and guarded clicks so the pressed control keeps focus instead of blurring to <body> when Chromium disables it.
  const starting = pending?.action === "start" && pending.source === "inspector";
  const stopping = pending?.action === "stop";
  const restarting = pending?.action === "restart";
  const workspaces = detail.workspaces;
  return (
    <aside
      ref={inspector}
      className="panel inspector"
      aria-label="Sandbox details"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.currentTarget.querySelector("dialog[open]")) onClose();
      }}
    >
      {compact && (
        <button ref={back} className="textbtn inspector-back" onClick={onClose}>
          <Icon name="back" size={16} /> All sandboxes
        </button>
      )}
      <Dunes awake={running} />
      <div className="inshead">
        {!compact && (
          <button
            className="iconbtn insclose"
            aria-label="Close sandbox details"
            title="Close sandbox details"
            onClick={onClose}
          >
            <Icon name="close" size={16} />
          </button>
        )}
        <Avatar key={detail.name} name={detail.name} />
        <h2 title={detail.name}>{detail.name}</h2>
        <StatePill state={detail.state} />
      </div>
      <div className="insbody" aria-busy={busy}>
        <button
          ref={primary}
          className="btn ink"
          aria-disabled={blocked || undefined}
          onClick={(event) => {
            if (blocked) return;
            if (!running && document.activeElement === event.currentTarget) {
              focusIntent.current = {
                name: detail.name,
                action: "start",
                element: event.currentTarget,
              };
            }
            onOpen();
          }}
        >
          {starting ? (
            <span className="spinner" aria-hidden="true" />
          ) : (
            <Icon name={running ? "terminal" : "play"} size={16} />
          )}
          {starting ? SandboxActionLabels.start : running ? "Open sandbox" : "Start sandbox"}
        </button>
        <div className="actions">
          {running ? (
            <>
              <button
                ref={stop}
                className="btn"
                aria-disabled={blocked || undefined}
                onClick={(event) => {
                  if (blocked) return;
                  focusIntent.current =
                    document.activeElement === event.currentTarget
                      ? { name: detail.name, action: "stop", element: event.currentTarget }
                      : null;
                  onAction("stop");
                }}
              >
                {stopping ? (
                  <span className="spinner" aria-hidden="true" />
                ) : (
                  <Icon name="stop" size={14} />
                )}
                {stopping ? SandboxActionLabels.stop : "Stop"}
              </button>
              <button
                ref={restart}
                className="btn"
                aria-disabled={blocked || undefined}
                onClick={(event) => {
                  if (blocked) return;
                  focusIntent.current =
                    document.activeElement === event.currentTarget
                      ? { name: detail.name, action: "restart", element: event.currentTarget }
                      : null;
                  onAction("restart");
                }}
              >
                {restarting ? (
                  <span className="spinner" aria-hidden="true" />
                ) : (
                  <Icon name="refresh" size={14} />
                )}
                {restarting ? SandboxActionLabels.restart : "Restart"}
              </button>
            </>
          ) : (
            <button
              className="btn danger"
              aria-disabled={blocked || undefined}
              onClick={() => {
                if (blocked) return;
                onRemove();
              }}
            >
              <Icon name="trash" size={14} />
              Remove
            </button>
          )}
        </div>
        <dl className="details inspector-details">
          <dt>Agent</dt>
          <dd>{detail.agent || "Not reported"}</dd>
          <dt>{workspaces.length > 1 ? "Workspaces" : "Workspace"}</dt>
          <dd>
            {workspaces.length ? (
              <ul className="inspector-workspaces">
                {workspaces.map((path, index) => (
                  <li key={`${path}-${index}`}>
                    <code title={path}>{path}</code>
                  </li>
                ))}
              </ul>
            ) : (
              <code>None (mountless)</code>
            )}
          </dd>
        </dl>
        <SandboxMcpSection
          key={detail.name}
          sandbox={detail.name}
          running={running}
          installed={installed}
          onNotice={onNotice}
        />
      </div>
      <div className="boundary-note">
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
    </aside>
  );
}
