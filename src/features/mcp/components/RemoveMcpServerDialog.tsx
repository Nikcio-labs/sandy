import { useEffect, useId, useRef, useState } from "react";
import type { McpServer } from "../../../domain/mcp";
import { removeMcpServer } from "../../../domain/mcp";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import { useDialogBackdropClose } from "../../../common/hooks/useDialogBackdropClose";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";
import { cleanupCopy, serverKind } from "../labels";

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
    // Close through the parent immediately: a close event left pending while the dialog exited could swallow a fast second open.
    closed.current = true;
    onClose();
    dialog.current?.close();
  };
  const backdrop = useDialogBackdropClose(close);

  const remove = async () => {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setRemoveError(null);
    try {
      await withActionTimeout(
        ACTION_TIMEOUT_MS,
        `Removing ${server.name} didn’t finish. Try again.`,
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
      {...backdrop}
    >
      <div aria-busy={busy}>
        <div className="sectionhead">
          <h2 id={`${id}-remove-title`}>Remove {server.name}?</h2>
          <button
            type="button"
            className="iconbtn"
            aria-label="Close remove server dialog"
            disabled={busy}
            onClick={close}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <p className="help intro" id={`${id}-remove-description`}>
          {cleanupCopy(serverKind(server))} Sandboxes already using it keep it.
        </p>
        {removeError && (
          <ErrorBanner title="Couldn’t remove this server.">
            <p>{removeError}</p>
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
            ) : (
              <>
                <Icon name="trash" size={16} /> Remove server
              </>
            )}
          </button>
        </div>
      </div>
    </dialog>
  );
}
