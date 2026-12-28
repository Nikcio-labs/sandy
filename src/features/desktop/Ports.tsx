import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ErrorBanner } from "../../common/components/ErrorBanner";
import Icon from "../../common/components/Icon";
import { ToastHost, type ToastNotice } from "../../common/components/Toast";
import { copyText } from "../../common/lib/clipboard";
import { ports, type PublishedPort } from "../../domain/desktop";

export function Ports({ name, hidden }: { name: string; hidden: boolean }) {
  const [busy, setBusy] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [list, setList] = useState<PublishedPort[]>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<ToastNotice | null>(null);
  const [remoteInput, setRemoteInput] = useState("");
  const [hostInput, setHostInput] = useState("");
  const request = useRef(0);
  const section = useRef<HTMLElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<{ id: string } | { refresh: true } | null>(null);

  const refresh = useCallback(async () => {
    const id = ++request.current;
    setBusy(true);
    setError("");
    try {
      const updated = await ports(name);
      if (request.current !== id) return;
      setList(updated);
    } catch (failure) {
      if (request.current !== id) return;
      setError(String(failure));
    } finally {
      if (request.current === id) setBusy(false);
    }
  }, [name]);

  useEffect(() => {
    setList(undefined);
    void refresh();
    return () => {
      // Invalidate in-flight reads from this mount or sandbox so their late responses cannot update the next one.
      request.current += 1;
    };
  }, [refresh]);

  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    pendingFocus.current = null;
    if ("refresh" in pending) {
      refreshButton.current?.focus({ preventScroll: true });
      return;
    }
    const target = [
      ...(section.current?.querySelectorAll<HTMLButtonElement>(".desktop-port-row .btn.danger") ?? []),
    ].find((node) => node.dataset.portId === pending.id);
    target?.focus({ preventScroll: true });
  }, [list]);

  const publish = async () => {
    const remote = Number(remoteInput);
    const host = hostInput.trim() ? Number(hostInput) : remote;
    if (!Number.isInteger(remote) || remote < 1 || remote > 65535) return;
    if (!Number.isInteger(host) || host < 1 || host > 65535) return;
    const id = ++request.current;
    setNotice(null);
    setBusy(true);
    setError("");
    try {
      const updated = await ports(name, {
        hostIp: "127.0.0.1",
        host,
        remote,
        protocol: "tcp4",
        publish: true,
      });
      if (request.current !== id) return;
      setList(updated);
      setRemoteInput("");
      setHostInput("");
      setNotice({ kind: "success", text: `Published 127.0.0.1:${host} → ${remote}/tcp4` });
    } catch (failure) {
      if (request.current !== id) return;
      setNotice({ kind: "error", text: `Couldn’t publish port: ${String(failure)}` });
    } finally {
      if (request.current === id) setBusy(false);
    }
  };

  const removeMapping = async (entry: PublishedPort, restoreFocus: boolean) => {
    if (busy || removingId) return;
    const index = list?.findIndex((item) => item.id === entry.id) ?? -1;
    const id = ++request.current;
    setNotice(null);
    setRemovingId(entry.id);
    setError("");
    try {
      const updated = await ports(name, {
        hostIp: entry.hostIp ?? undefined,
        host: entry.hostPort ?? undefined,
        remote: entry.sandboxPort,
        protocol: entry.protocol,
        publish: false,
      });
      if (request.current !== id) return;
      if (restoreFocus) {
        const neighbor = (index >= 0 ? updated[index] : undefined) ?? updated[index - 1];
        pendingFocus.current = neighbor ? { id: neighbor.id } : { refresh: true };
      }
      setList(updated);
      setNotice({
        kind: "success",
        text: `Removed ${entry.address ?? `port ${entry.sandboxPort}`} → ${entry.sandboxPort}/${entry.protocol}`,
      });
    } catch (failure) {
      if (request.current !== id) return;
      setNotice({ kind: "error", text: `Couldn’t remove port: ${String(failure)}` });
    } finally {
      if (request.current === id) setRemovingId(null);
    }
  };

  const copyAddress = async (address: string) => {
    try {
      await copyText(address);
      setNotice({ kind: "success", text: `Copied ${address}` });
    } catch (failure) {
      setNotice({ kind: "error", text: `Couldn’t copy address: ${String(failure)}` });
    }
  };

  const locked = busy || removingId !== null;

  return (
    <section ref={section} hidden={hidden} className="desktop-content desktop-ports" aria-label="Ports">
      <div className="panel group-body desktop-ports-card">
        <h2>Publish a port</h2>
        <p className="desktop-ports-help">
          Run a service on 0.0.0.0 inside the sandbox and reach it on this computer at 127.0.0.1.
          TCP mappings persist after disconnecting.
        </p>
        <form
          className="desktop-ports-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!locked) void publish();
          }}
        >
          <div className="fields">
            <label className="field">
              Sandbox port
              <input
                name="remote"
                type="number"
                className="fieldcontrol"
                placeholder="8080"
                required
                min={1}
                max={65535}
                value={remoteInput}
                readOnly={locked}
                aria-disabled={locked || undefined}
                onChange={(event) => {
                  if (locked) return;
                  setRemoteInput(event.target.value);
                }}
              />
            </label>
            <label className="field">
              Host port
              <input
                name="host"
                type="number"
                className="fieldcontrol"
                placeholder="Same as sandbox"
                min={1}
                max={65535}
                value={hostInput}
                readOnly={locked}
                aria-disabled={locked || undefined}
                onChange={(event) => {
                  if (locked) return;
                  setHostInput(event.target.value);
                }}
              />
            </label>
          </div>
          <div className="actionbar">
            <button
              type="submit"
              className="btn small primary"
              aria-disabled={locked || undefined}
              onClick={(event) => {
                if (locked) event.preventDefault();
              }}
            >
              <Icon name="plus" size={15} />
              Publish port
            </button>
          </div>
        </form>
      </div>

      {error && (
        <ErrorBanner title="Port command failed">
          <p>{error}</p>
        </ErrorBanner>
      )}

      <div className="panel group-body desktop-ports-card">
        <div className="desktop-tools desktop-ports-head">
          <h2>
            Published ports{" "}
            {list !== undefined && <span className="badge">{list.length}</span>}
          </h2>
          <button
            ref={refreshButton}
            type="button"
            className="textbtn"
            aria-disabled={locked || undefined}
            onClick={() => {
              if (locked) return;
              void refresh();
            }}
          >
            <Icon name="refresh" size={15} />
            Refresh ports
          </button>
        </div>
        {list === undefined && !error && (
          <p className="desktop-ports-empty" role="status">
            <span className="spinner" aria-hidden="true" /> Reading published ports…
          </p>
        )}
        {list?.length === 0 && (
          <p className="desktop-ports-empty">No published ports yet.</p>
        )}
        {list && list.length > 0 && (
          <ul className="desktop-ports-list">
            {list.map((entry) => {
              const isRemoving = removingId === entry.id;
              return (
                <li className="desktop-port-row" key={entry.id}>
                  <div className="desktop-port-info">
                    <code className="desktop-port-mapping">
                      {entry.address ?? "Auto host port"} → {entry.sandboxPort}/{entry.protocol}
                    </code>
                    <span
                      className={`badge desktop-port-state ${entry.active ? "desktop-port-active" : ""}`}
                    >
                      {entry.state ?? (entry.active ? "Active" : "Inactive")}
                    </span>
                  </div>
                  <div className="desktop-port-actions">
                    {entry.address && (
                      <button
                        type="button"
                        className="iconbtn"
                        aria-label={`Copy ${entry.address}`}
                        title="Copy address"
                        aria-disabled={locked || undefined}
                        onClick={() => {
                          if (locked) return;
                          void copyAddress(entry.address!);
                        }}
                      >
                        <Icon name="clipboard" size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn small danger"
                      data-port-id={entry.id}
                      aria-label={`Remove port mapping ${entry.address ?? entry.sandboxPort} to ${entry.sandboxPort}/${entry.protocol}`}
                      aria-disabled={locked || undefined}
                      onClick={(event) => {
                        if (locked) return;
                        void removeMapping(entry, document.activeElement === event.currentTarget);
                      }}
                    >
                      {isRemoving ? (
                        <span className="spinner" aria-hidden="true" />
                      ) : (
                        <Icon name="trash" size={14} />
                      )}
                      {isRemoving ? "Removing…" : "Remove"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {!hidden && <ToastHost notice={notice} onDismiss={() => setNotice(null)} />}
    </section>
  );
}
