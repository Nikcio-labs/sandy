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
  const back = useRef<HTMLButtonElement>(null);
  const inspector = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    // The panel reuses one scroll container across selections, so each sandbox starts at the top; polling replaces `detail` for the same sandbox and must keep the reader's place.
    if (inspector.current) inspector.current.scrollTop = 0;
    if (!compact) return;
    back.current?.focus({ preventScroll: true });
    back.current?.scrollIntoView({ block: "start" });
  }, [compact, detail.name]);
  // The spinner lives only in the button the user pressed; other controls keep their labels and stay disabled until the action settles.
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
        <button className="btn ink" disabled={busy || !installed} onClick={onOpen}>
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
                className="btn"
                disabled={busy || !installed}
                onClick={() => onAction("stop")}
              >
                {stopping ? (
                  <span className="spinner" aria-hidden="true" />
                ) : (
                  <Icon name="stop" size={14} />
                )}
                {stopping ? SandboxActionLabels.stop : "Stop"}
              </button>
              <button
                className="btn"
                disabled={busy || !installed}
                onClick={() => onAction("restart")}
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
            <button className="btn danger" disabled={busy || !installed} onClick={onRemove}>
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
