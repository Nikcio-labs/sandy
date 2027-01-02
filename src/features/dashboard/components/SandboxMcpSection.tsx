import { useId, useLayoutEffect, useRef, useState } from "react";
import { Badge } from "../../../common/components/Badge";
import { Button } from "../../../common/components/Button";
import { Spinner } from "../../../common/components/Progress";
import { unloadMcpServer } from "../../../domain/mcp";
import type { ToastNotice } from "../../../common/components/Toast";
import { Avatar } from "../../../common/components/Avatar";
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

/** The selected sandbox's MCP servers: the registrations added to it and direct add/remove controls. Changing the list is a running-only action; the read itself also works while stopped. */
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
  const section = useRef<HTMLElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const retryIntent = useRef<HTMLElement | null>(null);
  const unloadIntent = useRef<{ name: string; element: HTMLButtonElement } | null>(null);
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
        `Removing ${name} from ${sandbox} didn’t finish. Try again.`,
        () => unloadMcpServer(name, sandbox),
      );
      if (!mounted.current) return;
      onNotice({ kind: "success", text: `Removed ${name} from ${sandbox}.` });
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
    onNotice({ kind: "success", text: `Added ${name} to ${sandbox}.` });
    void refresh(true);
  };

  const busy = unloading !== null;
  const attached = snapshot?.servers ?? null;

  useLayoutEffect(() => {
    const intent = unloadIntent.current;
    if (!intent) return;
    const active = document.activeElement;
    if ((!active || active === document.body) && intent.element.isConnected) {
      intent.element.focus();
      return;
    }
    if (intent.name === unloading) return;
    unloadIntent.current = null;
    if (active && active !== document.body) return;
    if (intent.element.isConnected) return;
    const next = section.current?.querySelector<HTMLButtonElement>(".insmcp-unload");
    (next ?? addButton.current ?? refreshButton.current)?.focus();
  }, [attached, unloading]);

  useLayoutEffect(() => {
    const intent = retryIntent.current;
    if (!intent) return;
    if (loading) {
      const active = document.activeElement;
      if (!active || active === document.body) refreshButton.current?.focus();
      return;
    }
    retryIntent.current = null;
    if (intent.isConnected) return;
    const active = document.activeElement;
    if (active && active !== document.body && active !== refreshButton.current) return;
    const target = error
      ? section.current?.querySelector<HTMLButtonElement>(".insmcp-banner .banner button")
      : refreshButton.current;
    target?.focus();
  }, [error, loading]);

  return (
    <section
      ref={section}
      className="insmcp mt-[18px] border-t border-line pt-4"
      aria-labelledby={headingId}
      aria-busy={busy}
    >
      <div className="insmcp-head flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 max-[560px]:items-start">
        <h3
          id={headingId}
          className="m-0 flex min-w-0 flex-1 items-center gap-1.5 text-label tracking-[-0.2px]"
        >
          <span>MCP servers</span>
          {attached !== null && attached.length > 0 && <Badge>{attached.length}</Badge>}
        </h3>
        <div className="insmcp-actions ml-auto flex flex-none items-center gap-1">
          <Button
            ref={refreshButton}
            variant="icon"
            className="insmcp-refresh size-7 p-[5px]"
            aria-label="Refresh servers"
            title="Refresh servers"
            aria-disabled={loading || busy || !installed || undefined}
            onClick={() => {
              if (loading || busy || !installed) return;
              void refresh(true);
            }}
          >
            <Icon name="refresh" size={15} />
          </Button>
          {running && (
            <Button
              ref={addButton}
              size="small"
              aria-disabled={busy || !installed || undefined}
              onClick={() => {
                if (busy || !installed) return;
                setAdding(true);
              }}
            >
              <Icon name="plus" size={14} /> Add server
            </Button>
          )}
        </div>
      </div>

      {!running && (
        <p className="help insmcp-stopped mb-0 mt-2 text-meta leading-[1.55] text-muted">
          Start the sandbox to change its servers.
        </p>
      )}

      {loading && snapshot === null && !error && (
        <p
          className="statusline insmcp-status mb-0 mt-2.5 flex items-center gap-2.5 text-meta text-muted"
          role="status"
        >
          <Spinner /> Loading servers…
        </p>
      )}

      {error && (
        <div className="insmcp-banner mt-2.5">
          <ErrorBanner
            title={snapshot ? "Couldn’t refresh servers." : "Couldn’t read this sandbox’s servers."}
            actionLabel="Try again"
            disabled={loading || !installed}
            onAction={(trigger) => {
              retryIntent.current =
                trigger && document.activeElement === trigger ? trigger : null;
              void refresh(true);
            }}
          >
            <p>{error}</p>
            {snapshot && <p>Showing the last read.</p>}
          </ErrorBanner>
        </div>
      )}

      {snapshot && (
        <div className="insmcp-state mt-2.5">
          {attached === null ? (
            <p className="insmcp-empty m-0 rounded-lg border border-dashed border-line-strong bg-surface-soft px-2.5 py-[9px] text-meta leading-[1.55] text-muted">
              Can’t show the server list.
            </p>
          ) : attached.length === 0 ? (
            <p className="insmcp-empty m-0 rounded-lg border border-dashed border-line-strong bg-surface-soft px-2.5 py-[9px] text-meta leading-[1.55] text-muted">
              <strong className="block font-semibold text-ink">No servers added.</strong>
              <span className="mt-0.5 block">
                {running ? "Add one to give the agent its tools." : "Start the sandbox to add one."}
              </span>
            </p>
          ) : (
            <ul
              className="insmcp-list m-0 list-none overflow-hidden rounded-lg border border-line p-0"
              aria-label="MCP servers in this sandbox"
            >
              {attached.map((name) => (
                <li
                  className="insmcp-row flex min-h-[38px] items-center gap-2 border-b border-line px-2 py-1.5 last:border-b-0"
                  key={name}
                  data-sandbox-mcp={name}
                >
                  <Avatar name={name} className="size-6 rounded-md [&_svg]:size-[13px]" />
                  <span className="insmcp-name min-w-0 flex-1 text-meta font-semibold leading-[1.4] [overflow-wrap:anywhere]">
                    {name}
                  </span>
                  {running && (
                    <Button
                      size="small"
                      className="insmcp-unload min-h-[27px] gap-1 text-micro text-muted [&_.spinner]:size-2.5"
                      aria-label={`Stop using ${name}`}
                      title={`Stop using ${name} in ${sandbox}`}
                      aria-disabled={busy || !installed || undefined}
                      onClick={(event) => {
                        if (busy || !installed) return;
                        unloadIntent.current =
                          document.activeElement === event.currentTarget
                            ? { name, element: event.currentTarget }
                            : null;
                        void unload(name);
                      }}
                    >
                      {unloading === name ? (
                        <>
                          <Spinner /> Removing…
                        </>
                      ) : (
                        <>
                          <Icon name="trash" size={13} /> Stop using
                        </>
                      )}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {unloadError && (
        <div className="insmcp-banner mt-2.5">
          <ErrorBanner
            title={`Couldn’t remove ${unloadError.name}.`}
            actionLabel="Try again"
            disabled={busy || !running || !installed}
            onAction={(trigger) => {
              const name = unloadError.name;
              const target = section.current?.querySelector<HTMLButtonElement>(
                `.insmcp-row[data-sandbox-mcp="${CSS.escape(name)}"] .insmcp-unload`,
              );
              unloadIntent.current =
                trigger && document.activeElement === trigger && target
                  ? { name, element: target }
                  : null;
              void unload(name);
            }}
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
