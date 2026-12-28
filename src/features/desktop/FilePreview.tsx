import { useEffect, useRef, useState } from "react";
import { ErrorBanner } from "../../common/components/ErrorBanner";
import { preview, save } from "../../domain/desktop";

export type Content = Awaited<ReturnType<typeof preview>>;

interface Props {
  name: string;
  path: string;
  cache: Map<string, Content>;
  hidden: boolean;
  running: boolean;
  message: boolean;
  onDirty: (value: boolean) => void;
}

function remember(cache: Map<string, Content>, path: string, value: Content) {
  cache.delete(path);
  if (value.image && value.image.length > 2_000_000) return;
  if (cache.size >= 8) cache.delete(cache.keys().next().value!);
  cache.set(path, value);
}

export function FilePreview({ name, path, cache, hidden, running, message, onDirty }: Props) {
  const [content, setContent] = useState(() => cache.get(path));
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);
  const request = useRef(0);
  const dirty = draft !== undefined;

  useEffect(() => {
    if (!running || dirty) return;
    const id = ++request.current;
    let active = true;
    const frame = requestAnimationFrame(() => {
      void preview(name, path)
        .then((value) => {
          if (!active || id !== request.current) return;
          remember(cache, path, value);
          setContent(value);
          setError("");
        })
        .catch((failure: unknown) => {
          if (active && id === request.current) setError(String(failure));
        });
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [name, path, cache, revision, running, dirty]);

  const edit = (value: string | undefined) => {
    request.current++;
    setSaved(false);
    setDraft(value);
    onDirty(value !== undefined);
  };
  const commit = async () => {
    if (!running || saving || draft === undefined || content?.text == null || content.truncated)
      return;
    const text = content.text.includes("\r\n") ? draft.replaceAll("\n", "\r\n") : draft;
    setSaving(true);
    setError("");
    try {
      await save(name, path, content.text, text);
      const next = { ...content, text };
      remember(cache, path, next);
      setContent(next);
      edit(undefined);
      setSaved(true);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="desktop-editor" hidden={hidden} aria-label="File preview">
      <div className="desktop-tools">
        <code title={path}>{path}</code>
        {saved && <span role="status">Saved</span>}
        {dirty && (
          <button className="btn small" disabled={saving} onClick={() => edit(undefined)}>
            Discard
          </button>
        )}
        {!dirty && (
          <button
            className="btn small"
            disabled={!running}
            onClick={() => {
              setSaved(false);
              setRevision(revision + 1);
            }}
          >
            Reload
          </button>
        )}
        {content?.text != null && !content.truncated && (
          <button
            className="btn primary small"
            disabled={!running || !dirty || saving}
            onClick={() => void commit()}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        )}
      </div>
      {message && (
        <p className="banner" role="alert">
          Save or discard your changes before leaving this file.
        </p>
      )}
      {error && (
        <ErrorBanner title="File error">
          <p>{error}</p>
        </ErrorBanner>
      )}
      {!content ? (
        !error && (
          <span role="status" className="spinner desktop-delayed" aria-label="Reading file" />
        )
      ) : content.image ? (
        <img
          src={content.image}
          alt={path.split("/").pop()}
          onError={() => setError("This image could not be displayed.")}
        />
      ) : content.text === null ? (
        <p>
          {content.truncated ? "File too large for preview." : "Binary file."} Use Download in
          Explorer to save it.
        </p>
      ) : content.truncated ? (
        <>
          <p>Showing the first 1 MiB. Editing is disabled for partial files.</p>
          <pre>{content.text}</pre>
        </>
      ) : (
        <textarea
          className="fieldcontrol"
          aria-label="File contents"
          spellCheck={false}
          readOnly={saving}
          value={draft ?? content.text}
          wrap="off"
          onChange={(event) => {
            const value = event.currentTarget.value;
            edit(value === content.text?.replace(/\r\n?/g, "\n") ? undefined : value);
          }}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
              event.preventDefault();
              void commit();
            }
          }}
        />
      )}
    </section>
  );
}
