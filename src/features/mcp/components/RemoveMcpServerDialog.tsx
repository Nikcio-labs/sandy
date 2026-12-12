import { useEffect, useId, useRef, useState } from "react";
import type { McpServer } from "../../../domain/mcp";
import { removeMcpServer } from "../../../domain/mcp";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";
import { serverKind, trustCopy } from "../labels";

/** Confirms removal of the host-wide server configuration. */
export function RemoveMcpServerDialog({
  server,
  onRemoved,
  onClose,
}: {
  server: McpServer;
  onRemoved: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useMountedRef();
  const actionLock = useRef(false);
  const closed = useRef(false);
  const [busy, setBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  useEffect(() => {
    if (!dialog.current?.open) {
      dialog.current?.showModal();
      dialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
    }
  }, []);

  const close = () => {
    if (actionLock.current || closed.current) return;
    // Close through the parent immediately: a close event left pending while
    // the dialog exited could swallow a fast second open.
    closed.current = true;
    onClose();
    dialog.current?.close();
  };

  const remove = async () => {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setRemoveError(null);
    try {
      await withActionTimeout(
        ACTION_TIMEOUT_MS,
        `Removing ${server.name} did not finish. The server CLI may be stuck; try again.`,
        () => removeMcpServer(server.name),
      );
      if (!mounted.current) return;
      closed.current = true;
      onRemoved();
      dialog.current?.close();
    } catch (failure) {
      if (mounted.current) {
        setRemoveError(actionErrorMessage(failure));
        actionLock.current = false;
        setBusy(false);
      }
    }
  };

  const copy = trustCopy(serverKind(server));

  return (
    <dialog
      ref={dialog}
      className="appdialog"
      aria-labelledby={`${id}-remove-title`}
      aria-describedby={`${id}-remove-description`}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClose={() => {
        setRemoveError(null);
        if (closed.current) return;
        closed.current = true;
        onClose();
      }}
    >
      <div aria-busy={busy}>
        <div className="sectionhead">
          <h2 id={`${id}-remove-title`}>Remove {server.name}?</h2>
          <button
            type="button"
            className="iconbtn"
            aria-label="Close remove MCP server dialog"
            disabled={busy}
            onClick={close}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <p className="help intro" id={`${id}-remove-description`}>
          This deletes the server’s saved configuration on this computer. It does not disconnect
          sandboxes that already discovered or loaded the server; unload it from those sandboxes
          separately if they should stop using it.
        </p>
        <div className="banner">
          <strong>What is removed</strong>
          <p>{copy.cleanup}</p>
        </div>
        {removeError && (
          <ErrorBanner title="Couldn’t remove this MCP server.">
            <p>{removeError}</p>
            <span>Try removing it again.</span>
          </ErrorBanner>
        )}
        <div className="actionbar end">
          <button type="button" className="btn" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="btn danger"
            onClick={() => void remove()}
            disabled={busy}
          >
            {busy ? (
              <>
                <span className="spinner" /> Removing…
              </>
            ) : removeError ? (
              "Retry remove"
            ) : (
              <>
                <Icon name="trash" size={16} /> Remove server
              </>
            )}
          </button>
        </div>
        {busy && (
          <p className="statusline" role="status">
            Removing the MCP server…
          </p>
        )}
      </div>
    </dialog>
  );
}
