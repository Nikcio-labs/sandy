import { useEffect, useId, useMemo, useRef } from "react";
import { handleMarkdownLinkClick } from "../../../common/lib/markdown";
import { useDialogBackdropClose } from "../../../common/hooks/useDialogBackdropClose";
import Icon from "../../../common/components/Icon";
import { renderReleaseNotes } from "../releaseNotes";
import "./ChangelogDialog.css";

/** The update offer's "See changes" dialog: renders the release notes as markdown. The notes are the GitHub release body copied verbatim into the update manifest — the updater's signature covers the installer bundle, not these notes — so the rendered markup is sanitized before it goes into the dialog inline. */
export function ChangelogDialog({
  version,
  notes,
  onClose,
}: {
  version: string;
  notes: string;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!dialog.current?.open) {
      dialog.current?.showModal();
      dialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
    }
  }, []);

  const rendered = useMemo(() => renderReleaseNotes(notes), [notes]);
  const backdrop = useDialogBackdropClose(() => dialog.current?.close());

  return (
    <dialog
      ref={dialog}
      className="appdialog changelog-dialog"
      aria-labelledby={`${id}-changelog-title`}
      onClose={onClose}
      {...backdrop}
    >
      <button
        type="button"
        className="iconbtn dialogclose"
        aria-label="Close changelog"
        onClick={() => dialog.current?.close()}
      >
        <Icon name="close" size={20} />
      </button>
      <div className="changelog-head">
        <h2 id={`${id}-changelog-title`}>Changes in Sandy {version}</h2>
      </div>
      {rendered.kind === "html" ? (
        <div
          className="changelog-body"
          onClick={handleMarkdownLinkClick}
          dangerouslySetInnerHTML={{ __html: rendered.html }}
        />
      ) : (
        <div className="changelog-body changelog-body-plain">{rendered.text}</div>
      )}
    </dialog>
  );
}
