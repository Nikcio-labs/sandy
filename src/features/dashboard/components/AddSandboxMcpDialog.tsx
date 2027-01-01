import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button } from "../../../common/components/Button";
import {
  Dialog,
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../common/components/Dialog";
import { Spinner } from "../../../common/components/Progress";
import type { McpServer } from "../../../domain/mcp";
import { listMcpServers, loadMcpServer } from "../../../domain/mcp";
import { Avatar } from "../../../common/components/Avatar";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { SearchField } from "../../../common/components/SearchField";
import { StatusLine } from "../../../common/components/ActionBar";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";
import { serverMeta, statusLabel } from "../../mcp";

const pickerMeta = (server: McpServer): string => {
  const meta = serverMeta(server);
  return statusLabel(server.status) === "Sign-in needed" ? `${meta} · Sign in needed` : meta;
};

/** Picks one of the CLI's existing registrations and adds it to the running sandbox. The host-wide list is read only while this dialog is open; the inspector's own list read stays independent. */
export function AddSandboxMcpDialog({
  sandbox,
  attached,
  onAdded,
  onClose,
}: {
  sandbox: string;
  /** Names already added, or null when the inspector could not read them. */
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
        "Loading servers took too long. Try again.",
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
        `Adding ${name} to ${sandbox} didn’t finish. Try again.`,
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
    `${server.name} ${server.status}`.toLowerCase().includes(query),
  );

  return (
    <Dialog
      ref={dialog}
      className="mcp-picker-dialog"
      busy={busy !== null}
      aria-labelledby={`${id}-title`}
      onClose={() => {
        if (closed.current) return;
        closed.current = true;
        onClose();
      }}
    >
      <div aria-busy={busy !== null || loading}>
        <DialogHeader>
          <DialogTitle id={`${id}-title`}>Add server to {sandbox}</DialogTitle>
          <DialogClose label="Close add server dialog" />
        </DialogHeader>
        {error && (
          <ErrorBanner
            title="Couldn’t load servers."
            actionLabel="Try again"
            disabled={loading}
            onAction={() => void read()}
          >
            <p>{error}</p>
          </ErrorBanner>
        )}
        {actionError && (
          <ErrorBanner title="Couldn’t add this server.">
            <p>{actionError}</p>
          </ErrorBanner>
        )}
        {loading && servers === null && (
          <StatusLine>
            <Spinner /> Loading servers…
          </StatusLine>
        )}
        {servers !== null && servers.length > 0 && (
          <>
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="Search servers…"
              label="Search servers"
              wide
            />
            {attached === null && (
              <p className="help mcp-picker-note mb-3 mt-0 text-meta leading-normal text-muted">
                Can’t check what’s already added, so all servers are shown.
              </p>
            )}
            {available.length === 0 ? (
              <div className="mcp-picker-empty mt-1 rounded-card border border-dashed border-line-strong bg-surface-soft px-4 py-[14px] text-body-sm leading-[1.6] text-muted">
                <strong className="mb-1 block text-ink">All servers added.</strong>
                <p className="m-0">Add more on the MCP servers page.</p>
              </div>
            ) : visible.length === 0 ? (
              <div className="mcp-picker-empty mt-1 rounded-card border border-dashed border-line-strong bg-surface-soft px-4 py-[14px] text-body-sm leading-[1.6] text-muted">
                <strong className="mb-1 block text-ink">No matches.</strong>
                <Button variant="text" className="mt-1.5" onClick={() => setSearch("")}>
                  Clear search
                </Button>
              </div>
            ) : (
              <div
                className="mcp-picker max-h-[min(340px,45dvh)] overflow-y-auto rounded-card border border-line"
                role="group"
                aria-label="Saved MCP servers"
              >
                {visible.map((server) => (
                  <button
                    key={server.name}
                    type="button"
                    className="mcp-picker-row flex w-full items-center gap-3 border-0 border-b border-line bg-surface px-[13px] py-[11px] text-left last:border-b-0 hover:not-disabled:bg-surface-soft disabled:opacity-65 max-[560px]:px-[11px] max-[560px]:py-2.5"
                    data-mcp-pick={server.name}
                    aria-label={`${server.name} — ${pickerMeta(server)} — Add to ${sandbox}`}
                    disabled={busy !== null}
                    onClick={() => void add(server.name)}
                  >
                    <Avatar name={server.name} className="size-8 rounded-md [&_svg]:size-[15px]" />
                    <span className="mcp-picker-info min-w-0 flex-1">
                      <strong className="block text-body-sm [overflow-wrap:anywhere]">
                        {server.name}
                      </strong>{" "}
                      <small className="mt-0.5 block text-[12.5px] leading-[1.4] text-muted">
                        {pickerMeta(server)}
                      </small>
                    </span>
                    <span className="mcp-picker-action inline-flex flex-none items-center gap-1.5 text-meta font-semibold text-brand-dark [&_.spinner]:size-2.5">
                      {busy === server.name ? (
                        <>
                          <Spinner /> Adding…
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
          <div className="mcp-picker-empty mt-1 rounded-card border border-dashed border-line-strong bg-surface-soft px-4 py-[14px] text-body-sm leading-[1.6] text-muted">
            <strong className="mb-1 block text-ink">No servers yet.</strong>
            <p className="m-0">Add one on the MCP servers page.</p>
          </div>
        )}
        <DialogFooter className="mt-[18px]">
          <Button onClick={close} disabled={busy !== null}>
            Cancel
          </Button>
        </DialogFooter>
        <p className="sr-only" role="status">
          {busy ? `Adding ${busy} to ${sandbox}…` : ""}
        </p>
      </div>
    </Dialog>
  );
}
