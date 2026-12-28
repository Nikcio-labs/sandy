import { useEffect, useRef, useState } from "react";
import { ErrorBanner } from "../../common/components/ErrorBanner";
import { MarkdownView } from "../../common/components/MarkdownView";
import { isMarkdownPath } from "../../common/lib/markdown";
import { preview, save } from "../../domain/desktop";

export type Content = Awaited<ReturnType<typeof preview>>;
export type PreviewMode = "preview" | "text";

interface Props {
  name: string;
  path: string;
  cache: Map<string, Content>;
  hidden: boolean;
  running: boolean;
  message: boolean;
  initialMode?: PreviewMode;
  onDirty: (value: boolean) => void;
}

function remember(cache: Map<string, Content>, path: string, value: Content) {
  cache.delete(path);
  if (value.image && value.image.length > 2_000_000) return;
  if (cache.size >= 8) cache.delete(cache.keys().next().value!);
  cache.set(path, value);
}

export function FilePreview({
  name,
  path,
  cache,
  hidden,
  running,
  message,
  initialMode = "preview",
  onDirty,
}: Props) {
  const markdown = isMarkdownPath(path);
  const [mode, setMode] = useState<PreviewMode>(() => (markdown ? initialMode : "text"));
  const [content, setContent] = useState(() => cache.get(path));
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);
  const request = useRef(0);
  const dirty = draft !== undefined;
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    if (!running || dirtyRef.current) return;
    const id = ++request.current;
    let active = true;
    const frame = requestAnimationFrame(() => {
      void preview(name, path)
        .then((value) => {
          if (!active || id !== request.current || dirtyRef.current) return;
          remember(cache, path, value);
          setContent(value);
          setError("");
        })
        .catch((failure: unknown) => {
          if (active && id === request.current && !dirtyRef.current) setError(String(failure));
        });
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [name, path, cache, revision, running]);

  const edit = (value: string | undefined) => {
    request.current++;
    dirtyRef.current = value !== undefined;
    setSaved(false);
    setDraft(value);
    onDirty(value !== undefined);
  };

  const commit = async () => {
    if (!running || saving || draft === undefined || content?.text == null || content.truncated)
      return;
    const text = content.text.includes("\r\n") ? draft.replace(/\r?\n/g, "\r\n") : draft;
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

  const textValue = draft ?? content?.text ?? "";

  return (
    <section
      className="desktop-editor"
      hidden={hidden}
      aria-label="File preview"
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
          event.preventDefault();
          void commit();
        }
      }}
    >
      <div className="desktop-tools">
        <code className="desktop-filepath" title={path}>
          {path}
        </code>
        {saved && <span role="status">Saved</span>}
        {markdown && content?.text != null && (
          <div className="desktop-mode-switch" role="group" aria-label="Markdown view">
            <button
              type="button"
              aria-pressed={mode === "preview"}
              onClick={() => setMode("preview")}
            >
              Preview
            </button>
            <button
              type="button"
              aria-pressed={mode === "text"}
              onClick={() => setMode("text")}
            >
              Text
            </button>
          </div>
        )}
        {dirty && (
          <button
            className="btn small"
            disabled={saving}
            onClick={() => {
              edit(undefined);
              setRevision((value) => value + 1);
            }}
          >
            Discard
          </button>
        )}
        {!dirty && (
          <button
            className="btn small"
            disabled={!running}
            onClick={() => {
              setSaved(false);
              setRevision((value) => value + 1);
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
          className="desktop-preview-image"
          src={content.image}
          alt={path.split("/").pop()}
          onError={() => setError("This image could not be displayed.")}
        />
      ) : content.text === null ? (
        <p>
          {content.truncated ? "File too large for preview." : "Binary file."} Use Download in
          Explorer to save it.
        </p>
      ) : markdown && mode === "preview" ? (
        <>
          {content.truncated && (
            <p className="desktop-partial-note">
              Showing the first 1 MiB. Editing is disabled for partial files.
            </p>
          )}
          <MarkdownView source={textValue} />
        </>
      ) : content.truncated ? (
        <>
          <p className="desktop-partial-note">
            Showing the first 1 MiB. Editing is disabled for partial files.
          </p>
          <pre>{content.text}</pre>
        </>
      ) : (
        <textarea
          className="fieldcontrol"
          aria-label="File contents"
          spellCheck={false}
          readOnly={saving}
          value={textValue}
          wrap="off"
          onChange={(event) => {
            const value = event.currentTarget.value;
            edit(value === content.text?.replace(/\r\n?/g, "\n") ? undefined : value);
          }}
        />
      )}
    </section>
  );
}
