import { useId, useMemo } from "react";
import { Dialog, DialogClose, DialogTitle } from "../../../common/components/Dialog";
import { openUrl } from "../../../common/platform";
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

  const rendered = useMemo(() => renderReleaseNotes(notes), [notes]);

  // The notes are link-heavy and this is the app's only rendered HTML. Any anchor that keeps its default action replaces the running app, so every link is intercepted; only absolute http(s) targets leave for the system browser, while relative, protocol-relative, fragment, empty, and mailto links stay inert.
  const onBodyClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const anchor = (event.target as HTMLElement).closest("a");
    if (!anchor) return;
    event.preventDefault();
    const href = anchor.getAttribute("href");
    if (href === null || !/^https?:\/\//i.test(href)) return;
    try {
      const url = new URL(href, window.location.href);
      if (url.protocol !== "http:" && url.protocol !== "https:") return;
      void openUrl(url.href).catch(() => {
        // Without a system browser the link simply does nothing; there is no in-app surface to report it on.
      });
    } catch {
      // A malformed link cannot be handed to the opener; it stays inert.
    }
  };

  return (
    <Dialog
      className="changelog-dialog"
      initialFocus="button"
      aria-labelledby={`${id}-changelog-title`}
      onClose={onClose}
    >
      <DialogClose floating label="Close changelog" />
      <div className="changelog-head">
        <DialogTitle id={`${id}-changelog-title`}>Changes in Sandy {version}</DialogTitle>
      </div>
      {rendered.kind === "html" ? (
        <div
          className="changelog-body"
          onClick={onBodyClick}
          dangerouslySetInnerHTML={{ __html: rendered.html }}
        />
      ) : (
        <div className="changelog-body changelog-body-plain">{rendered.text}</div>
      )}
    </Dialog>
  );
}
