import { useEffect, useId, useRef, useState } from "react";
import type { SavedTemplate } from "../../../domain/templates";
import { deleteTemplate } from "../../../domain/templates";
import { pickExistingTemplatePath } from "../../../domain/catalog";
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
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useMountedRef();
  const actionLock = useRef(false);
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
      let confirmPath: string | undefined;
      if (template.custom) {
        // The recorded location is not a user gesture: ask for the file again
        // before unlinking something outside Sandy's own storage.
        const located = await pickExistingTemplatePath(template.path);
        if (!located) {
          if (mounted.current) {
            setDeleteError(
              "The template file location was not confirmed, so the template was not deleted.",
            );
            actionLock.current = false;
            setBusy(false);
          }
          return;
        }
        confirmPath = located;
      }
      await withActionTimeout(
        ACTION_TIMEOUT_MS,
        `Deleting ${template.name} did not finish. Try again.`,
        () => deleteTemplate(template.id, confirmPath),
      );
      if (!mounted.current) return;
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
        onClose();
      }}
    >
      <div aria-busy={busy}>
        <div className="sectionhead">
          <h2 id={`${id}-delete-title`}>Delete {template.name}?</h2>
          <button
            type="button"
            className="iconbtn"
            aria-label="Close delete dialog"
            disabled={busy}
            onClick={close}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <p className="help intro" id={`${id}-delete-description`}>
          This permanently removes the saved template file <code>{template.path}</code>.
          {template.custom &&
            " Because it is stored outside Sandy’s library, you’ll locate the file to confirm it first."}{" "}
          Sandboxes already created from it keep working.
        </p>
        {deleteError && (
          <ErrorBanner title="Couldn’t delete this template.">
            <p>{deleteError}</p>
            <span>Try deleting it again.</span>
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
                <span className="spinner" /> Deleting…
              </>
            ) : deleteError ? (
              "Retry delete"
            ) : (
              <>
                <Icon name="trash" size={16} />{" "}
                {template.custom ? "Locate and delete" : "Delete template"}
              </>
            )}
          </button>
        </div>
        {busy && (
          <p className="statusline" role="status">
            {template.custom
              ? "Waiting for the template file location…"
              : "Removing the saved template file…"}
          </p>
        )}
      </div>
    </dialog>
  );
}
