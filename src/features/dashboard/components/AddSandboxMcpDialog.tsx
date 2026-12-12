import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { McpServer } from "../../../domain/mcp";
import { listMcpServers, loadMcpServer } from "../../../domain/mcp";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { SearchField } from "../../../common/components/SearchField";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";
import "./SandboxMcp.css";

function serverMeta(server: McpServer): string {
  const transport = server.transport.trim();
  const authorization = /needs?-auth|authorization required/i.test(server.status)
    ? "Authorization required"
    : "";
  return [transport, authorization].filter(Boolean).join(" · ") || "Registered on this computer";
}

/**
 * Picks one of the CLI's existing registrations and loads it into the running
 * sandbox. The host-wide list is read only while this dialog is open; the
 * inspector's own list read stays independent.
 */
export function AddSandboxMcpDialog({
  sandbox,
  attached,
  onAdded,
  onClose,
}: {
  sandbox: string;
  /** Names already attached, or null when the inspector could not read them. */
  attached: string[] | null;
  onAdded: (name: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useMountedRef();
  const request = useRef(0);
  const actionLock = useRef(false);
  const closed = useRef(false);
  const [servers, setServers] = useState<McpServer[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const read = useCallback(async () => {
    const requestId = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const list = await withActionTimeout(
        ACTION_TIMEOUT_MS,
        "Reading registered MCP servers did not finish. Try again.",
        () => listMcpServers(),
      );
      if (!mounted.current || requestId !== request.current) return;
      setServers(list);
    } catch (failure) {
      if (!mounted.current || requestId !== request.current) return;
      setError(actionErrorMessage(failure));
    } finally {
      if (mounted.current && requestId === request.current) setLoading(false);
    }
  }, [mounted]);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    void read();
    return () => {
      request.current += 1;
    };
  }, [read]);

  useEffect(() => {
    if (servers === null) return;
    dialog.current?.querySelector<HTMLInputElement>("input[type='search']")?.focus();
  }, [servers]);

  const close = () => {
    if (actionLock.current || closed.current) return;
    closed.current = true;
    onClose();
    dialog.current?.close();
  };

  const add = async (name: string) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(name);
    setActionError(null);
    try {
      await withActionTimeout(
        ACTION_TIMEOUT_MS,
        `Loading ${name} into ${sandbox} did not finish. Try again.`,
        () => loadMcpServer(name, sandbox),
      );
      if (!mounted.current) return;
      closed.current = true;
      onAdded(name);
      dialog.current?.close();
    } catch (failure) {
      if (!mounted.current) return;
      setActionError(actionErrorMessage(failure));
      actionLock.current = false;
      setBusy(null);
    }
  };

  const attachedNames = new Set(attached ?? []);
  const available = (servers ?? []).filter((server) => !attachedNames.has(server.name));
  const query = search.trim().toLowerCase();
  const visible = available.filter((server) =>
    `${server.name} ${server.transport} ${server.status}`.toLowerCase().includes(query),
  );

  return (
    <dialog
      ref={dialog}
      className="appdialog mcp-picker-dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClose={() => {
        if (closed.current) return;
        closed.current = true;
        onClose();
      }}
    >
      <div aria-busy={busy !== null || loading}>
        <div className="sectionhead">
          <div>
            <h2 id={`${id}-title`}>Add MCP server to {sandbox}</h2>
          </div>
          <button
            type="button"
            className="iconbtn"
            aria-label="Close add MCP server dialog"
            disabled={busy !== null}
            onClick={close}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <p className="help intro" id={`${id}-description`}>
          Choose a server registered on this computer. Its tools become available in this sandbox
          right away.
        </p>
        {error && (
          <ErrorBanner
            title="Couldn’t read registered MCP servers."
            actionLabel="Try again"
            disabled={loading}
            onAction={() => void read()}
          >
            <p>{error}</p>
          </ErrorBanner>
        )}
        {actionError && (
          <ErrorBanner title="Couldn’t load this server into the sandbox.">
            <p>{actionError}</p>
          </ErrorBanner>
        )}
        {loading && servers === null && (
          <p className="statusline" role="status">
            <span className="spinner" aria-hidden="true" /> Reading registered MCP servers…
          </p>
        )}
        {servers !== null && servers.length > 0 && (
          <>
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="Search registered servers…"
              label="Search registered MCP servers"
              wide
            />
            {attached === null && (
              <p className="help mcp-picker-note">
                Current attachments are unavailable, so every registration is listed.
              </p>
            )}
            {available.length === 0 ? (
              <div className="mcp-picker-empty">
                <strong>Every registered MCP server is already attached.</strong>
                <p>Register another server on the MCP servers page, then come back.</p>
              </div>
            ) : visible.length === 0 ? (
              <div className="mcp-picker-empty">
                <strong>No matching MCP servers.</strong>
                <p>Try a name or transport.</p>
                <button type="button" className="textbtn" onClick={() => setSearch("")}>
                  Clear search
                </button>
              </div>
            ) : (
              <div className="mcp-picker" role="group" aria-label="Registered MCP servers">
                {visible.map((server) => (
                  <button
                    key={server.name}
                    type="button"
                    className="mcp-picker-row"
                    data-mcp-pick={server.name}
                    aria-label={`Add ${server.name} to ${sandbox}`}
                    disabled={busy !== null}
                    onClick={() => void add(server.name)}
                  >
                    <Icon name="mcp" size={18} />
                    <span>
                      <strong>{server.name}</strong>
                      <small>{serverMeta(server)}</small>
                    </span>
                    <span className="mcp-picker-action">
                      {busy === server.name ? (
                        <>
                          <span className="spinner" aria-hidden="true" /> Adding…
                        </>
                      ) : (
                        <>
                          <Icon name="plus" size={14} /> Add
                        </>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {servers !== null && servers.length === 0 && (
          <div className="mcp-picker-empty">
            <strong>No MCP servers are registered on this computer.</strong>
            <p>Add one on the MCP servers page, then come back.</p>
          </div>
        )}
        <div className="actionbar end">
          <button type="button" className="btn" onClick={close} disabled={busy !== null}>
            Cancel
          </button>
        </div>
        <p className="sr-only" role="status">
          {busy ? `Adding ${busy} to ${sandbox}…` : ""}
        </p>
      </div>
    </dialog>
  );
}
