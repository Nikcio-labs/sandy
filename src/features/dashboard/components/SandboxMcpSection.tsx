import { useId, useRef, useState } from "react";
import { unloadMcpServer } from "../../../domain/mcp";
import type { ToastNotice } from "../../../common/components/Toast";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";
import { useSandboxMcp } from "../hooks/useSandboxMcp";
import { AddSandboxMcpDialog } from "./AddSandboxMcpDialog";
import "./SandboxMcp.css";

function modeLabel(mode: string): string {
  const normalized = mode.toLowerCase();
  if (normalized === "static") return "Static";
  if (normalized === "dynamic") return "Dynamic";
  return mode;
}

function modeHelp(mode: string | null): string {
  const normalized = mode?.toLowerCase();
  if (normalized === "static") return "Only the servers attached here are exposed to the agent.";
  if (normalized === "dynamic") return "The agent can discover and attach registered servers.";
  return mode === null
    ? "The CLI did not report the gateway mode."
    : `The CLI reported the mode “${mode}”.`;
}

/**
 * The selected sandbox's MCP gateway: its mode, the registrations attached to
 * it, and direct add/unload controls. Loading into and unloading from a
 * sandbox is a running-only change; the read itself also works while stopped.
 */
export function SandboxMcpSection({
  sandbox,
  running,
  installed,
  onNotice,
}: {
  sandbox: string;
  running: boolean;
  installed: boolean;
  onNotice: (notice: ToastNotice) => void;
}) {
  const headingId = useId();
  const mounted = useMountedRef();
  const actionLock = useRef(false);
  const [adding, setAdding] = useState(false);
  const [unloading, setUnloading] = useState<string | null>(null);
  const [unloadError, setUnloadError] = useState<{ name: string; message: string } | null>(null);
  const { snapshot, loading, error, refresh } = useSandboxMcp({ sandbox, installed, running });

  const unload = async (name: string) => {
    if (actionLock.current || !running || !installed) return;
    actionLock.current = true;
    setUnloading(name);
    setUnloadError(null);
    try {
      await withActionTimeout(
        ACTION_TIMEOUT_MS,
        `Unloading ${name} from ${sandbox} did not finish. Try again.`,
        () => unloadMcpServer(name, sandbox),
      );
      if (!mounted.current) return;
      onNotice({ kind: "success", text: `Unloaded ${name} from ${sandbox}.` });
      await refresh(true);
    } catch (failure) {
      if (!mounted.current) return;
      setUnloadError({ name, message: actionErrorMessage(failure) });
    } finally {
      actionLock.current = false;
      if (mounted.current) setUnloading(null);
    }
  };

  const handleAdded = (name: string) => {
    setAdding(false);
    onNotice({ kind: "success", text: `Loaded ${name} into ${sandbox}.` });
    void refresh(true);
  };

  const busy = unloading !== null;
  const attached = snapshot?.servers ?? null;
  const mode = snapshot?.mode?.trim() || null;

  return (
    <section className="insmcp" aria-labelledby={headingId} aria-busy={busy}>
      <div className="insmcp-head">
        <h3 id={headingId}>
          <Icon name="mcp" size={16} />
          <span>MCP servers</span>
          {attached !== null && attached.length > 0 && (
            <span className="badge">{attached.length}</span>
          )}
        </h3>
        <div className="insmcp-actions">
          <button
            type="button"
            className="iconbtn insmcp-refresh"
            aria-label="Refresh MCP servers"
            title="Refresh MCP servers"
            disabled={loading || busy || !installed}
            onClick={() => void refresh(true)}
          >
            <Icon name="refresh" size={15} />
          </button>
          {running && (
            <button
              type="button"
              className="btn small"
              disabled={busy || !installed}
              onClick={() => setAdding(true)}
            >
              <Icon name="plus" size={14} /> Add server
            </button>
          )}
        </div>
      </div>

      {!running && (
        <p className="help insmcp-stopped">
          Start the sandbox to add or remove servers. Attachments stay with the sandbox across
          restarts.
        </p>
      )}

      {loading && snapshot === null && !error && (
        <p className="statusline insmcp-status" role="status">
          <span className="spinner" aria-hidden="true" /> Reading the MCP gateway…
        </p>
      )}

      {error && (
        <div className="insmcp-banner">
          <ErrorBanner
            title={
              snapshot
                ? "Couldn’t refresh MCP servers."
                : "Couldn’t read the sandbox’s MCP gateway."
            }
            actionLabel="Try again"
            disabled={loading || !installed}
            onAction={() => void refresh(true)}
          >
            <p>{error}</p>
            {snapshot && <p>Showing the last successful read.</p>}
          </ErrorBanner>
        </div>
      )}

      {snapshot && (
        <div className="insmcp-state">
          <div className="insmcp-mode">
            <span className={`badge ${mode?.toLowerCase() === "dynamic" ? "violet" : ""}`.trim()}>
              {mode === null ? "Mode unavailable" : modeLabel(mode)}
            </span>
            {attached !== null && attached.length > 0 && (
              <span className="insmcp-count">{attached.length} attached</span>
            )}
          </div>
          <p className="help insmcp-help">{modeHelp(mode)}</p>
          {attached === null ? (
            <p className="insmcp-empty">
              <strong>Attached servers unavailable.</strong>
              <span>The CLI did not report which servers are attached.</span>
            </p>
          ) : attached.length === 0 ? (
            <p className="insmcp-empty">
              <strong>No MCP servers attached.</strong>
              <span>
                {running
                  ? "Add a registered server to give the agent its tools."
                  : "Start the sandbox to add or remove servers."}
              </span>
            </p>
          ) : (
            <ul className="insmcp-list" aria-label="Attached MCP servers">
              {attached.map((name) => (
                <li className="insmcp-row" key={name} data-sandbox-mcp={name}>
                  <Icon name="mcp" size={15} />
                  <span className="insmcp-name">{name}</span>
                  {running && (
                    <button
                      type="button"
                      className="btn small insmcp-unload"
                      aria-label={`Unload ${name}`}
                      title={`Unload ${name} from ${sandbox}`}
                      disabled={busy || !installed}
                      onClick={() => void unload(name)}
                    >
                      {unloading === name ? (
                        <>
                          <span className="spinner" aria-hidden="true" /> Unloading…
                        </>
                      ) : (
                        <>
                          <Icon name="stop" size={12} /> Unload
                        </>
                      )}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {unloadError && (
        <div className="insmcp-banner">
          <ErrorBanner
            title={`Couldn’t unload ${unloadError.name}.`}
            actionLabel="Try again"
            disabled={busy || !running || !installed}
            onAction={() => void unload(unloadError.name)}
          >
            <p>{unloadError.message}</p>
          </ErrorBanner>
        </div>
      )}

      {adding && (
        <AddSandboxMcpDialog
          sandbox={sandbox}
          attached={attached}
          onAdded={handleAdded}
          onClose={() => setAdding(false)}
        />
      )}
    </section>
  );
}
