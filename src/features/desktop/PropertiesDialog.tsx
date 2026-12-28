import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ErrorBanner } from "../../common/components/ErrorBanner";
import { useDialogBackdropClose } from "../../common/hooks/useDialogBackdropClose";
import Icon from "../../common/components/Icon";
import { properties, type FileProperties } from "../../domain/desktop";
import type { ExplorerEntry } from "./ExplorerDialog";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 ? value.toFixed(1) : value.toFixed(2)} ${units[unit]} (${bytes.toLocaleString()} B)`;
}

function formatTimestamp(epochSeconds: number): string {
  try {
    return new Date(epochSeconds * 1000).toLocaleString();
  } catch {
    return String(epochSeconds);
  }
}

export function PropertiesDialog({
  sandbox,
  entry,
  onClose,
}: {
  sandbox: string;
  entry: ExplorerEntry;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const doneButton = useRef<HTMLButtonElement>(null);
  const retryIntent = useRef(false);
  const [data, setData] = useState<FileProperties | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const node = dialog.current;
    if (!node?.open) node?.showModal();
    node?.querySelector<HTMLButtonElement>("button")?.focus();
  }, []);

  useLayoutEffect(() => {
    const active = document.activeElement;
    const inside = !!active && active !== document.body && !!dialog.current?.contains(active);
    if (retryIntent.current) {
      if (error) {
        if (!inside || active === closeButton.current) {
          dialog.current
            ?.querySelector<HTMLButtonElement>(".banner.error button")
            ?.focus({ preventScroll: true });
        }
        retryIntent.current = false;
        return;
      }
      if (data) retryIntent.current = false;
    }
    if (inside) return;
    const fallback = error
      ? dialog.current?.querySelector<HTMLButtonElement>(".banner.error button")
      : data
        ? doneButton.current
        : closeButton.current;
    fallback?.focus({ preventScroll: true });
  }, [error, data]);

  useEffect(() => {
    let active = true;
    void properties(sandbox, entry.path)
      .then((result) => {
        if (!active) return;
        setData(result);
        setError(null);
      })
      .catch((failure: unknown) => {
        if (!active) return;
        setData(null);
        setError(String(failure));
      });
    return () => {
      active = false;
    };
  }, [sandbox, entry.path, revision]);

  const close = () => dialog.current?.close();
  const backdrop = useDialogBackdropClose(close);

  return (
    <dialog
      ref={dialog}
      className="appdialog desktop-properties-dialog"
      aria-labelledby={`${id}-title`}
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
      {...backdrop}
    >
      <div className="sectionhead">
        <h2 id={`${id}-title`}>{entry.name}</h2>
        <button
          ref={closeButton}
          type="button"
          className="iconbtn"
          aria-label="Close properties dialog"
          onClick={close}
        >
          <Icon name="close" size={20} />
        </button>
      </div>
      {error && (
        <ErrorBanner
          title="Couldn’t read properties."
          actionLabel="Try again"
          onAction={() => {
            retryIntent.current = true;
            closeButton.current?.focus({ preventScroll: true });
            setError(null);
            setRevision((value) => value + 1);
          }}
        >
          <p>{error}</p>
        </ErrorBanner>
      )}
      {!data && !error && (
        <p className="desktop-properties-loading" role="status">
          <span className="spinner" aria-hidden="true" /> Reading properties…
        </p>
      )}
      {data && (
        <div className="desktop-properties-body">
          <section aria-labelledby={`${id}-general`}>
            <h3 id={`${id}-general`}>General</h3>
            <dl className="details desktop-properties-list">
              <dt>Path</dt>
              <dd>
                <code>{data.path}</code>
              </dd>
              <dt>Type</dt>
              <dd>{data.kind}</dd>
              {data.isFolder ? (
                <>
                  <dt>Items</dt>
                  <dd>{data.itemCount !== null ? data.itemCount : "—"}</dd>
                </>
              ) : (
                <>
                  <dt>Size</dt>
                  <dd>{formatBytes(data.size)}</dd>
                </>
              )}
              <dt>Permissions</dt>
              <dd>
                <code>{data.permissions}</code> ({data.mode})
              </dd>
              <dt>Owner</dt>
              <dd>
                {data.owner}:{data.group}
              </dd>
              {data.modified !== null && (
                <>
                  <dt>Modified</dt>
                  <dd>{formatTimestamp(data.modified)}</dd>
                </>
              )}
              {data.created !== null && (
                <>
                  <dt>Created</dt>
                  <dd>{formatTimestamp(data.created)}</dd>
                </>
              )}
            </dl>
          </section>
          {data.image && (
            <section aria-labelledby={`${id}-image`}>
              <h3 id={`${id}-image`}>Image</h3>
              <dl className="details desktop-properties-list">
                <dt>Format</dt>
                <dd>{data.image.format}</dd>
                {data.image.width !== null && data.image.height !== null && (
                  <>
                    <dt>Dimensions</dt>
                    <dd>
                      {data.image.width} × {data.image.height} px
                    </dd>
                  </>
                )}
                {data.image.color && (
                  <>
                    <dt>Color</dt>
                    <dd>{data.image.color}</dd>
                  </>
                )}
              </dl>
            </section>
          )}
          {data.image && data.image.exif.length > 0 && (
            <section aria-labelledby={`${id}-exif`}>
              <h3 id={`${id}-exif`}>EXIF metadata</h3>
              <dl className="details desktop-properties-list">
                {data.image.exif.map((field) => (
                  <div className="desktop-properties-pair" key={field.label}>
                    <dt>{field.label}</dt>
                    <dd>{field.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      )}
      <div className="actionbar end">
        <button ref={doneButton} type="button" className="btn primary" onClick={close}>
          Done
        </button>
      </div>
    </dialog>
  );
}
