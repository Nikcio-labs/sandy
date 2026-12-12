import { useCallback, useEffect, useRef, useState } from "react";
import type { McpServer } from "../../../domain/mcp";
import { listMcpServers } from "../../../domain/mcp";
import type { SandboxInfo } from "../../../domain/sandbox";
import { listSandboxes } from "../../../domain/sandbox";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { PageHead } from "../../../common/components/PageHead";
import { SearchField } from "../../../common/components/SearchField";
import { ToastHost, type ToastNotice } from "../../../common/components/Toast";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import { actionErrorMessage } from "../../../common/lib/actionTimeout";
import { AddMcpServerDialog } from "./AddMcpServerDialog";
import { McpServerPane } from "./McpServerPane";
import { RemoveMcpServerDialog } from "./RemoveMcpServerDialog";
import { serverIcon, serverMeta, statusLabel, statusTone } from "../labels";
import "./McpServersPage.css";

/**
 * MCP servers → the host-wide list. A server lives in the CLI's configuration
 * on this computer until it is loaded into a running sandbox; the detail pane
 * owns authorization, sandbox loading, and removal.
 */
export default function McpServersPage() {
  const mounted = useMountedRef();
  const addButton = useRef<HTMLButtonElement | null>(null);
  const loadingLock = useRef(false);
  const generation = useRef(0);
  const [servers, setServers] = useState<McpServer[] | null>(null);
  const [sandboxes, setSandboxes] = useState<SandboxInfo[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sandboxesError, setSandboxesError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<McpServer | null>(null);
  const [notice, setNotice] = useState<ToastNotice | null>(null);

  const refresh = useCallback(async (): Promise<McpServer[] | null> => {
    if (loadingLock.current) return null;
    loadingLock.current = true;
    const requestGeneration = generation.current;
    setLoading(true);
    setError(null);
    setSandboxesError(null);
    try {
      const [serverResult, sandboxResult] = await Promise.allSettled([
        listMcpServers(),
        listSandboxes(),
      ]);
      if (!mounted.current || requestGeneration !== generation.current) return null;

      let next: McpServer[] | null = null;
      if (serverResult.status === "fulfilled") {
        next = serverResult.value;
        setServers(next);
      } else {
        setError(actionErrorMessage(serverResult.reason));
      }
      if (sandboxResult.status === "fulfilled") {
        setSandboxes(sandboxResult.value);
      } else {
        setSandboxesError(actionErrorMessage(sandboxResult.reason));
      }
      return next;
    } finally {
      if (requestGeneration === generation.current) {
        loadingLock.current = false;
        if (mounted.current) setLoading(false);
      }
    }
  }, [mounted]);

  useEffect(() => {
    generation.current += 1;
    loadingLock.current = false;
    void refresh();
    return () => {
      generation.current += 1;
    };
  }, [refresh]);

  const selectedServer = (servers ?? []).find((server) => server.name === selected) ?? null;
  const visible = (servers ?? []).filter((server) =>
    `${server.name} ${server.transport} ${server.status}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  const closePane = () => {
    if (!selected) {
      setSelected(null);
      return;
    }
    const name = selected;
    setSelected(null);
    // The pane's back button disappears with the pane, so focus returns to
    // the row that opened it.
    window.requestAnimationFrame(() => {
      document
        .querySelector<HTMLButtonElement>(`[data-mcp-row="${CSS.escape(name)}"]`)
        ?.focus();
    });
  };

  const handleAdded = (name: string) => {
    setAdding(false);
    setNotice({ kind: "success", text: `${name} added. Authorize or load it when you’re ready.` });
    void (async () => {
      const next = await refresh();
      if (next?.some((server) => server.name === name)) setSelected(name);
    })();
  };

  const handleRemoved = (name: string) => {
    setRemoving(null);
    setSelected(null);
    setNotice({ kind: "success", text: `${name} removed from this computer.` });
    void refresh();
    window.requestAnimationFrame(() => addButton.current?.focus());
  };

  return (
    <div className={selectedServer ? "mcphome pane-open" : "mcphome"}>
      {selectedServer ? (
        <McpServerPane
          key={selectedServer.name}
          server={selectedServer}
          sandboxes={sandboxes}
          sandboxesError={sandboxesError}
          sandboxesLoading={loading && sandboxes === null}
          onBack={closePane}
          onRefreshSandboxes={() => void refresh()}
          onChanged={() => void refresh()}
          onNotice={setNotice}
          onRemove={() => setRemoving(selectedServer)}
        />
      ) : (
        <>
          <PageHead
            title="MCP servers"
            subtitle="Model Context Protocol servers configured on this computer."
            action={
              <button
                ref={addButton}
                type="button"
                className="btn primary"
                onClick={() => setAdding(true)}
              >
                <Icon name="plus" size={16} /> <span>Add MCP server</span>
              </button>
            }
          />
          <div className="banner mcp-trustbanner">
            <strong>Only add MCP servers you trust.</strong>
            <p>
              Registering makes a server available to dynamic gateways that can discover it, even
              before you load it into a sandbox. Its tools use the server’s own host or remote
              account access, not the sandbox’s permissions.
            </p>
          </div>
          <section className="panel" aria-busy={loading}>
            <div className="listhead">
              <h2>Configured here</h2>
              {servers !== null && <span className="badge">{servers.length}</span>}
              <SearchField
                value={search}
                onChange={setSearch}
                placeholder="Search MCP servers…"
                label="Search MCP servers"
              />
              <button
                type="button"
                className="iconbtn"
                aria-label="Refresh MCP servers"
                disabled={loading}
                onClick={() => void refresh()}
              >
                <Icon name="refresh" size={16} />
              </button>
            </div>
            <div className="mcplinks">
              {error && (
                <div className="panelnotice">
                  <ErrorBanner
                    title="Couldn’t load MCP servers."
                    actionLabel="Try again"
                    disabled={loading}
                    onAction={() => void refresh()}
                  >
                    <p>{error}</p>
                  </ErrorBanner>
                </div>
              )}
              {loading && servers === null && (
                <div className="empty" role="status">
                  <p className="help">
                    <span className="spinner" /> Reading MCP servers…
                  </p>
                </div>
              )}
              {servers !== null && servers.length === 0 && (
                <div className="empty">
                  <span className="avatar">
                    <Icon name="code" size={22} />
                  </span>
                  <h3>No MCP servers yet</h3>
                  <p>
                    Add a hosted endpoint, a manifest, or a local command to give your sandboxes
                    extra tools.
                  </p>
                  <button type="button" className="btn primary" onClick={() => setAdding(true)}>
                    Add MCP server
                  </button>
                </div>
              )}
              {!!servers?.length && (
                <>
                  {!visible.length && (
                    <div className="empty">
                      <span className="avatar sand">
                        <Icon name="search" size={22} />
                      </span>
                      <h3>No matching MCP servers</h3>
                      <p>Try a name, transport, or status.</p>
                      <button type="button" className="btn" onClick={() => setSearch("")}>
                        Clear search
                      </button>
                    </div>
                  )}
                  {visible.map((server) => (
                    <button
                      type="button"
                      className="linkrow"
                      key={server.name}
                      data-mcp-row={server.name}
                      onClick={() => setSelected(server.name)}
                    >
                      <Icon name={serverIcon(server)} size={20} />
                      <span>
                        <strong>{server.name}</strong>
                        <small>{serverMeta(server)}</small>
                      </span>
                      <span className={`mcp-status ${statusTone(server.status)}`}>
                        <span className="dot" aria-hidden="true" />
                        {statusLabel(server.status)}
                      </span>
                      <Icon name="chevron-right" size={16} />
                    </button>
                  ))}
                  {search && (
                    <p className="resultcount" role="status">
                      Showing {visible.length} of {servers.length} MCP servers
                    </p>
                  )}
                </>
              )}
            </div>
          </section>
        </>
      )}
      {adding && (
        <AddMcpServerDialog onAdded={handleAdded} onClose={() => setAdding(false)} />
      )}
      {removing && (
        <RemoveMcpServerDialog
          server={removing}
          onRemoved={() => handleRemoved(removing.name)}
          onClose={() => setRemoving(null)}
        />
      )}
      <ToastHost notice={notice} onDismiss={() => setNotice(null)} />
    </div>
  );
}
