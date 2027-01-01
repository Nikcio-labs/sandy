import { useId, useRef, useState } from "react";
import { Button } from "../../../common/components/Button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../common/components/Dialog";
import { Spinner } from "../../../common/components/Progress";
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

  const close = () => {
    if (actionLock.current || closed.current) return;
    // Close through the parent immediately: a close event left pending while the dialog exited could swallow a fast second open.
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
    <Dialog
      ref={dialog}
      busy={busy}
      initialFocus="button"
      aria-labelledby={`${id}-remove-title`}
      aria-describedby={`${id}-remove-description`}
      onClose={() => {
        setRemoveError(null);
        if (closed.current) return;
        closed.current = true;
        onClose();
      }}
    >
      <div aria-busy={busy}>
        <DialogHeader>
          <DialogTitle id={`${id}-remove-title`}>Remove {server.name}?</DialogTitle>
          <DialogClose label="Close remove server dialog" />
        </DialogHeader>
        <DialogDescription id={`${id}-remove-description`}>
          {cleanupCopy(serverKind(server))} Sandboxes already using it keep it.
        </DialogDescription>
        {removeError && (
          <ErrorBanner title="Couldn’t remove this server.">
            <p>{removeError}</p>
          </ErrorBanner>
        )}
        <DialogFooter>
          <Button onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => void remove()}
            disabled={busy}
          >
            {busy ? (
              <>
                <Spinner /> Removing…
              </>
            ) : (
              <>
                <Icon name="trash" size={16} /> Remove server
              </>
            )}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  );
}
