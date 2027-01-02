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
import type { SandboxInfo } from "../../../domain/sandbox";
import { removeSandbox } from "../../../domain/sandbox";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { StatusLine } from "../../../common/components/ActionBar";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";

/** Asks for confirmation, then deletes the sandbox via `sbx rm`. */
export function RemoveSandboxDialog({
  sandbox,
  onRemoved,
  onClose,
}: {
  sandbox: SandboxInfo;
  onRemoved: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useMountedRef();
  const actionLock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const close = () => {
    if (actionLock.current) return;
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
        `Removing ${sandbox.name} did not finish. The sandbox CLI may be stuck; try again.`,
        () => removeSandbox(sandbox.name),
      );
      if (!mounted.current) return;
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
        onClose();
      }}
    >
      <div aria-busy={busy}>
        <DialogHeader>
          <DialogTitle id={`${id}-remove-title`}>Remove {sandbox.name}?</DialogTitle>
          <DialogClose label="Close remove dialog" keepFocusableWhenBusy />
        </DialogHeader>
        <DialogDescription id={`${id}-remove-description`}>
          This permanently deletes the sandbox {sandbox.name} and its internal files. A folder
          shared with your computer keeps its files, and persistent kit volumes are kept until you
          remove them separately.
        </DialogDescription>
        {removeError && (
          <ErrorBanner title="Couldn’t remove this sandbox.">
            <p>{removeError}</p>
            <span>Try removing it again.</span>
          </ErrorBanner>
        )}
        <DialogFooter>
          <Button
            aria-disabled={busy || undefined}
            onClick={close}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            busy={busy}
            onClick={() => void remove()}
          >
            {busy ? "Removing…" : removeError ? (
              "Retry remove"
            ) : (
              <>
                <Icon name="trash" size={16} /> Remove sandbox
              </>
            )}
          </Button>
        </DialogFooter>
        {busy && (
          <StatusLine>
            Removing the sandbox…
          </StatusLine>
        )}
      </div>
    </Dialog>
  );
}
