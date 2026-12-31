import { useEffect, useId, useRef, useState } from "react";
import type { SavedTemplate } from "../../../domain/templates";
import { deleteTemplate } from "../../../domain/templates";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";

/** Asks for confirmation, then deletes the saved template file and record. */
export function DeleteTemplateDialog({
  template,
  onDeleted,
  onClose,
}: {
  template: SavedTemplate;
  onDeleted: () => void;
  /** `deleted` is true when the dialog closed after the delete or remove succeeded. */
  onClose: (deleted: boolean) => void;
}) {
  const id = useId();
  const isLocalFile = template.source === "local_file";
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useMountedRef();
  const actionLock = useRef(false);
  const deleted = useRef(false);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!dialog.current?.open) {
      dialog.current?.showModal();
      dialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
    }
  }, []);

  const close = () => {
    if (actionLock.current) return;
    dialog.current?.close();
  };

  const remove = async () => {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setDeleteError(null);
    try {
      await withActionTimeout(
        ACTION_TIMEOUT_MS,
        isLocalFile
          ? `Removing ${template.name} did not finish. Try again.`
          : `Deleting ${template.name} did not finish. Try again.`,
        () => deleteTemplate(template.id),
      );
      if (!mounted.current) return;
      deleted.current = true;
      onDeleted();
      dialog.current?.close();
    } catch (failure) {
      if (mounted.current) {
        setDeleteError(actionErrorMessage(failure));
        actionLock.current = false;
        setBusy(false);
      }
    }
  };

  return (
    <dialog
      ref={dialog}
      className="appdialog"
      aria-labelledby={`${id}-delete-title`}
      aria-describedby={`${id}-delete-description`}
      onCancel={(event) => {
        if (actionLock.current) event.preventDefault();
      }}
      onClose={() => {
        setDeleteError(null);
        onClose(deleted.current);
      }}
    >
      <div aria-busy={busy}>
        <div className="sectionhead">
          <h2 id={`${id}-delete-title`}>
            {isLocalFile ? `Remove ${template.name}?` : `Delete ${template.name}?`}
          </h2>
          <button
            type="button"
            className="iconbtn"
            aria-label={isLocalFile ? "Close remove dialog" : "Close delete dialog"}
            disabled={busy}
            onClick={close}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <p className="help intro" id={`${id}-delete-description`}>
          {isLocalFile ? (
            <>
              This removes {template.name} from your Templates library. The local file{" "}
              <code>{template.path}</code> stays untouched on disk, and sandboxes already created
              from it keep working.
            </>
          ) : (
            <>
              This permanently removes the saved template file <code>{template.path}</code>.
              Sandboxes already created from it keep working.
            </>
          )}
        </p>
        {deleteError && (
          <ErrorBanner
            title={
              isLocalFile ? "Couldn’t remove this template." : "Couldn’t delete this template."
            }
          >
            <p>{deleteError}</p>
            <span>{isLocalFile ? "Try removing it again." : "Try deleting it again."}</span>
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
                <span className="spinner" /> {isLocalFile ? "Removing…" : "Deleting…"}
              </>
            ) : deleteError ? (
              isLocalFile ? (
                "Retry remove"
              ) : (
                "Retry delete"
              )
            ) : (
              <>
                <Icon name="trash" size={16} />{" "}
                {isLocalFile ? "Remove from library" : "Delete template"}
              </>
            )}
          </button>
        </div>
        {busy && (
          <p className="statusline" role="status">
            {isLocalFile
              ? "Removing the template from your library…"
              : "Removing the saved template file…"}
          </p>
        )}
      </div>
    </dialog>
  );
}
