import { useEffect, useId, useMemo, useRef } from "react";
import Icon from "../../../common/components/Icon";
import { renderReleaseNotes } from "../releaseNotes";
import "./ChangelogDialog.css";

/**
 * The update offer's "See changes" dialog: renders the release notes as
 * markdown. The notes are the GitHub release body copied verbatim into the
 * update manifest — the updater's signature covers the installer bundle, not
 * these notes — so they are labeled as unsigned and sanitized without links
 * before they go into the dialog inline.
 */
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

  const html = useMemo(() => renderReleaseNotes(notes), [notes]);

  return (
    <dialog
      ref={dialog}
      className="appdialog"
      aria-labelledby={`${id}-changelog-title`}
      onClose={onClose}
    >
      <div className="sectionhead">
        <h2 id={`${id}-changelog-title`}>Changes in Sandy {version}</h2>
        <button
          type="button"
          className="iconbtn"
          aria-label="Close changelog"
          onClick={() => dialog.current?.close()}
        >
          <Icon name="close" size={20} />
        </button>
      </div>
      <div className="banner" role="note">
        <strong>Unsigned release metadata</strong>
        <p>
          These notes come from the update manifest, which Sandy does not verify. Only the
          downloaded installer is signed and checked before it is installed. Check anything here
          against the project's release page on GitHub before acting on it.
        </p>
      </div>
      <div className="changelog-body" dangerouslySetInnerHTML={{ __html: html }} />
    </dialog>
  );
}
