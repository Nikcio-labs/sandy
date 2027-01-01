import { useId, useMemo } from "react";
import { Dialog, DialogClose, DialogTitle } from "../../../common/components/Dialog";
import { openUrl } from "../../../common/platform";
import { renderReleaseNotes } from "../releaseNotes";
import "./ChangelogDialog.css";

/** The update offer's "See changes" dialog: renders sanitized release-notes Markdown. */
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

  const onBodyClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const anchor = (event.target as HTMLElement).closest("a");
    if (!anchor) return;
    event.preventDefault();
    const href = anchor.getAttribute("href");
    if (href === null || !/^https?:\/\//i.test(href)) return;
    try {
      const url = new URL(href, window.location.href);
      if (url.protocol !== "http:" && url.protocol !== "https:") return;
      void openUrl(url.href).catch(() => {});
    } catch {
      // Malformed link stays inert.
    }
  };

  return (
    <Dialog
      className="changelog-dialog flex h-fit flex-col overflow-hidden p-0"
      initialFocus="button"
      aria-labelledby={`${id}-changelog-title`}
      onClose={onClose}
    >
      <DialogClose floating label="Close changelog" />
      <div className="changelog-head shrink-0 px-[var(--dialog-pad)] pt-[var(--dialog-pad)]">
        <DialogTitle id={`${id}-changelog-title`} className="mb-0 mr-9 mt-0">
          Changes in Sandy {version}
        </DialogTitle>
      </div>
      {rendered.kind === "html" ? (
        <div
          className="changelog-body mt-0 min-h-0 flex-1 overflow-y-auto px-[var(--dialog-pad)] pb-[var(--dialog-pad)] pt-[14px] text-body-sm leading-[1.7] text-ink [overflow-wrap:anywhere] [scroll-padding-block:14px_var(--dialog-pad)]"
          onClick={onBodyClick}
          dangerouslySetInnerHTML={{ __html: rendered.html }}
        />
      ) : (
        <div className="changelog-body changelog-body-plain mt-0 min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap px-[var(--dialog-pad)] pb-[var(--dialog-pad)] pt-[14px] text-body-sm leading-[1.7] text-ink [overflow-wrap:anywhere] [scroll-padding-block:14px_var(--dialog-pad)]">
          {rendered.text}
        </div>
      )}
    </Dialog>
  );
}
