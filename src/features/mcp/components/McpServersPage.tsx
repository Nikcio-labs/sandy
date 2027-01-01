import { useCallback, useEffect, useRef, useState } from "react";
import { EmptyState } from "../../../common/components/EmptyState";
import {
  Panel,
  PanelFooter,
  PanelHeader,
  PanelNotice,
} from "../../../common/components/Panel";
import { SegmentedControl } from "../../../common/components/SegmentedControl";
import { LinkRow } from "../../../common/components/LinkRow";
import { Button } from "../../../common/components/Button";
import { Spinner } from "../../../common/components/Progress";
import type { McpServer } from "../../../domain/mcp";
import { listMcpServers } from "../../../domain/mcp";
import type { SandboxInfo } from "../../../domain/sandbox";
import { listSandboxes } from "../../../domain/sandbox";
import Icon from "../../../common/components/Icon";
import { Avatar } from "../../../common/components/Avatar";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { PageHead } from "../../../common/components/PageHead";
import { SearchField } from "../../../common/components/SearchField";
import { ToastHost, type ToastNotice } from "../../../common/components/Toast";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import { actionErrorMessage } from "../../../common/lib/actionTimeout";
import { AddMcpServerDialog } from "./AddMcpServerDialog";
import { McpCatalog } from "./McpCatalog";
import type { Setup } from "../catalog";
import { McpServerPane } from "./McpServerPane";
import { RemoveMcpServerDialog } from "./RemoveMcpServerDialog";
import { serverMeta, statusLabel, statusTone } from "../labels";
import { cn } from "../../../common/lib/cn";

const MCP_STATUS_BASE =
  "mcp-status inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[5px] bg-surface-sunken px-[7px] py-[3px] text-[12px] font-semibold leading-[1.5] text-muted";
const MCP_STATUS_TONES: Record<string, string> = {
  ok: "bg-green-soft text-green",
  attention: "bg-sand-soft text-sand",
  error: "bg-red-soft text-red",
};

export default function McpServersPage() {
  const mounted = useMountedRef();
  const addButton = useRef<HTMLButtonElement | null>(null);
  const pendingRead = useRef<Promise<unknown> | null>(null);
  const generation = useRef(0);
  const [servers, setServers] = useState<McpServer[] | null>(null);
  const [sandboxes, setSandboxes] = useState<SandboxInfo[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sandboxesError, setSandboxesError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState<Setup | null>(null);
  const [browsing, setBrowsing] = useState(true);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [removing, setRemoving] = useState<McpServer | null>(null);
  const [notice, setNotice] = useState<ToastNotice | null>(null);

  const refresh = useCallback(async (): Promise<McpServer[] | null> => {
    // A registration or sign-in can finish during a read. Wait out that snapshot before requesting one that includes the change.
    if (pendingRead.current) await pendingRead.current;
    if (!mounted.current) return null;
    const requestGeneration = generation.current;
    setLoading(true);
    setError(null);
    setSandboxesError(null);
    try {
      const read = Promise.allSettled([listMcpServers(), listSandboxes()]);
      pendingRead.current = read;
      const [serverResult, sandboxResult] = await read;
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
        pendingRead.current = null;
        if (mounted.current) setLoading(false);
      }
    }
  }, [mounted]);

  useEffect(() => {
    generation.current += 1;
    pendingRead.current = null;
    void refresh();
    return () => {
      generation.current += 1;
    };
  }, [refresh]);

  const selectedServer = (servers ?? []).find((server) => server.name === selected) ?? null;
  const visible = (servers ?? []).filter((server) =>
    `${server.name} ${server.transport} ${serverMeta(server)} ${server.status} ${statusLabel(server.status)}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  const closePane = () => {
    if (!selected) return;
    const name = selected;
    setSelected(null);
    // The pane's back button disappears with the pane, so focus returns to the row that opened it.
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLButtonElement>(`[data-mcp-row="${CSS.escape(name)}"]`)?.focus();
    });
  };

  const handleAdded = (name: string) => {
    setAdding(null);
    setBrowsing(false);
    setSearch("");
    setNotice({ kind: "success", text: `${name} added.` });
    void (async () => {
      const next = await refresh();
      if (next?.some((server) => server.name === name)) setSelected(name);
    })();
  };

  const handleRemoved = (name: string) => {
    setRemoving(null);
    setSelected(null);
    setNotice({ kind: "success", text: `${name} removed.` });
    void refresh();
    window.requestAnimationFrame(() => addButton.current?.focus());
  };

  return (
    <div
      className={cn(
        "mcphome [&_.panecontent>*]:max-w-[920px] [&_.banner+.mcp-catalog]:mt-md",
        selectedServer && "pane-open flex min-h-0 flex-1 flex-col",
      )}
    >
      {selectedServer ? (
        <McpServerPane
          key={selectedServer.name}
          server={selectedServer}
          serverError={error}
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
            subtitle="Connect tools to your sandboxes and templates."
            action={
              <SegmentedControl
                className="m-0 w-[220px]"
                label="MCP view"
                value={browsing ? "catalog" : "saved"}
                options={[
                  { value: "catalog", label: "Catalog" },
                  { value: "saved", label: servers && !error ? `Saved (${servers.length})` : "Saved" },
                ]}
                onChange={(value) => setBrowsing(value === "catalog")}
              />
            }
          />
          {browsing && error && (
            <ErrorBanner
              title="Couldn’t load saved servers."
              actionLabel="Try again"
              disabled={loading}
              onAction={() => void refresh()}
            >
              <p>{error}</p>
            </ErrorBanner>
          )}
          {browsing ? (
            <McpCatalog search={catalogSearch} onSearch={setCatalogSearch} onChoose={setAdding} />
          ) : (
            <Panel as="section" aria-busy={loading}>
              <PanelHeader>
                <h2>Saved on this computer</h2>
                <SearchField
                  value={search}
                  onChange={setSearch}
                  placeholder="Search servers…"
                  label="Search servers"
                />
                <Button
                  variant="icon"
                  aria-label="Refresh servers"
                  disabled={loading}
                  onClick={() => void refresh()}
                >
                  <Icon name="refresh" size={16} />
                </Button>
                <Button
                  ref={addButton}
                  size="small"
                  onClick={() => setBrowsing(true)}
                >
                  <Icon name="plus" size={14} /> Add server
                </Button>
              </PanelHeader>
              <div className="mcplinks">
                {error && (
                  <PanelNotice>
                    <ErrorBanner
                      title="Couldn’t load servers."
                      actionLabel="Try again"
                      disabled={loading}
                      onAction={() => void refresh()}
                    >
                      <p>{error}</p>
                    </ErrorBanner>
                  </PanelNotice>
                )}
                {loading && servers === null && (
                  <EmptyState role="status">
                    <p className="mt-2 block text-body-sm font-normal leading-relaxed text-muted [overflow-wrap:anywhere]">
                      <Spinner /> Loading servers…
                    </p>
                  </EmptyState>
                )}
                {servers !== null && servers.length === 0 && (
                  <EmptyState>
                    <span className="avatar">
                      <Icon name="mcp" size={22} />
                    </span>
                    <h3>No servers yet</h3>
                    <p>Add one to give your sandboxes extra tools.</p>
                  </EmptyState>
                )}
                {!!servers?.length && (
                  <>
                    {!visible.length && (
                      <EmptyState>
                        <span className="avatar sand">
                          <Icon name="search" size={22} />
                        </span>
                        <h3>No matches</h3>
                        <p>Try a name.</p>
                        <Button onClick={() => setSearch("")}>
                          Clear search
                        </Button>
                      </EmptyState>
                    )}
                    {visible.map((server) => (
                      <LinkRow
                        key={server.name}
                        data-mcp-row={server.name}
                        onClick={() => setSelected(server.name)}
                        leading={<Avatar name={server.name} className="shrink-0" />}
                        description={serverMeta(server)}
                        trailing={
                          <span
                            className={cn(
                              MCP_STATUS_BASE,
                              MCP_STATUS_TONES[statusTone(server.status)],
                            )}
                          >
                            <span className="dot" aria-hidden="true" />
                            {statusLabel(server.status)}
                          </span>
                        }
                      >
                        {server.name}
                      </LinkRow>
                    ))}
                    {search && (
                      <PanelFooter>
                        Showing {visible.length} of {servers.length} servers
                      </PanelFooter>
                    )}
                  </>
                )}
              </div>
            </Panel>
          )}
        </>
      )}
      {adding && (
        <AddMcpServerDialog
          setup={adding}
          servers={servers ?? []}
          onAdded={handleAdded}
          onClose={() => setAdding(null)}
        />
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
