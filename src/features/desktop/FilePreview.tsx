import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ErrorBanner } from "../../common/components/ErrorBanner";
import { HtmlView } from "../../common/components/HtmlView";
import Icon from "../../common/components/Icon";
import { MarkdownView } from "../../common/components/MarkdownView";
import { useDialogBackdropClose } from "../../common/hooks/useDialogBackdropClose";
import { isHtmlPath } from "../../common/lib/htmlPreview";
import { isMarkdownPath, toggleMarkdownTask } from "../../common/lib/markdown";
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
  anchor?: string;
  anchorNonce?: number;
  onOpenFile: (resolvedPath: string, anchor?: string) => void;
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
  anchor,
  anchorNonce,
  onOpenFile,
  onDirty,
}: Props) {
  const markdown = isMarkdownPath(path);
  const html = isHtmlPath(path);
  const previewable = markdown || html;
  const fullscreenId = useId();
  const [mode, setMode] = useState<PreviewMode>(() => (previewable ? initialMode : "text"));
  const [fullscreen, setFullscreen] = useState(false);
  const fullscreenDialog = useRef<HTMLDialogElement>(null);
  const fullscreenTrigger = useRef<HTMLButtonElement>(null);
  const fullscreenFocusFrame = useRef<number | null>(null);
  const [content, setContent] = useState(() => cache.get(path));
  const [draft, setDraft] = useState<string>();
  const draftRef = useRef<string | undefined>(draft);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [revision, setRevision] = useState(0);
  const request = useRef(0);
  const dirty = draft !== undefined;
  const dirtyRef = useRef(dirty);

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(
    () => () => {
      if (fullscreenFocusFrame.current !== null) cancelAnimationFrame(fullscreenFocusFrame.current);
    },
    [],
  );

  useEffect(() => {
    if (!fullscreen) return;
    if (fullscreenFocusFrame.current !== null) {
      cancelAnimationFrame(fullscreenFocusFrame.current);
      fullscreenFocusFrame.current = null;
    }
    const node = fullscreenDialog.current;
    if (node && !node.open) node.showModal();
    node?.querySelector<HTMLButtonElement>(".markdown-fullscreen-close")?.focus();
  }, [fullscreen]);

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

  const resolveImage = useCallback(
    async (resolvedPath: string): Promise<string | null> => {
      const cached = cache.get(resolvedPath);
      if (cached?.image) return cached.image;
      const result = await preview(name, resolvedPath);
      remember(cache, resolvedPath, result);
      return result.image;
    },
    [name, cache],
  );

  const edit = (value: string | undefined) => {
    request.current++;
    draftRef.current = value;
    dirtyRef.current = value !== undefined;
    setSaved(false);
    setDraft(value);
    onDirty(value !== undefined);
  };

  const commit = async () => {
    if (
      !running ||
      savingRef.current ||
      draft === undefined ||
      content?.text == null ||
      content.truncated
    )
      return;
    const newline = content.text.includes("\r\n")
      ? "\r\n"
      : content.text.includes("\r")
        ? "\r"
        : "\n";
    const text = newline === "\n" ? draft : draft.replace(/\r\n?|\n/g, newline);
    const savedDraft = draft;
    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      await save(name, path, content.text, text);
      const next = { ...content, text };
      remember(cache, path, next);
      setContent(next);
      if (draftRef.current === savedDraft) {
        edit(undefined);
        setSaved(true);
      } else {
        setSaved(false);
      }
    } catch (failure) {
      setError(String(failure));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const closeFullscreen = () => {
    fullscreenDialog.current?.close();
  };
  const fullscreenBackdrop = useDialogBackdropClose(closeFullscreen);

  const handleOpenLinkedFile = (resolvedPath: string, nextAnchor?: string) => {
    if (fullscreen) closeFullscreen();
    onOpenFile(resolvedPath, nextAnchor);
  };

  const textValue = draft ?? content?.text ?? "";
  const canFullscreen = (previewable && content?.text != null) || !!content?.image;

  const normalizeNewlines = (value: string) => value.replace(/\r\n?/g, "\n");
  const originalText = content?.text ?? null;

  const handleToggleTask =
    running && originalText !== null && !content?.truncated
      ? (taskIndex: number) => {
          const next = toggleMarkdownTask(textValue, taskIndex);
          if (next === textValue) return;
          edit(
            normalizeNewlines(next) === normalizeNewlines(originalText) ? undefined : next,
          );
        }
      : undefined;

  const renderToolbar = (inFullscreen: boolean) => (
    <div className="desktop-tools">
      <code className="desktop-filepath" id={inFullscreen ? fullscreenId : undefined} title={path}>
        {path}
      </code>
      {saved && <span role="status">Saved</span>}
      {previewable && content?.text != null && (
        <div
          className="desktop-mode-switch"
          role="group"
          aria-label={markdown ? "Markdown view" : "HTML view"}
        >
          <button
            type="button"
            aria-pressed={mode === "preview"}
            onClick={() => setMode("preview")}
          >
            Preview
          </button>
          <button type="button" aria-pressed={mode === "text"} onClick={() => setMode("text")}>
            Text
          </button>
        </div>
      )}
      {dirty && (
        <button
          type="button"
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
          type="button"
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
          type="button"
          className="btn primary small"
          disabled={!running || !dirty || saving}
          onClick={() => void commit()}
        >
          {saving ? "Saving…" : "Save"}
        </button>
      )}
      {canFullscreen && !inFullscreen && (
        <button
          ref={fullscreenTrigger}
          type="button"
          className="iconbtn"
          aria-label="Open fullscreen preview"
          title="Fullscreen"
          onClick={() => setFullscreen(true)}
        >
          <Icon name="maximize" size={16} />
        </button>
      )}
      {inFullscreen && (
        <button
          type="button"
          className="iconbtn markdown-fullscreen-close"
          aria-label="Close fullscreen preview"
          title="Close fullscreen"
          onClick={closeFullscreen}
        >
          <Icon name="close" size={18} />
        </button>
      )}
    </div>
  );

  const renderDocumentBody = () => {
    if (!content || content.text === null) return null;
    if (markdown && mode === "preview") {
      return (
        <>
          {content.truncated && (
            <p className="desktop-partial-note">
              Showing the first 1 MiB. Editing is disabled for partial files.
            </p>
          )}
          <MarkdownView
            source={textValue}
            basePath={path}
            resolveImage={resolveImage}
            onOpenFile={handleOpenLinkedFile}
            onToggleTask={handleToggleTask}
            anchor={anchor}
            anchorNonce={anchorNonce}
          />
        </>
      );
    }
    if (html && mode === "preview") {
      return (
        <>
          {content.truncated && (
            <p className="desktop-partial-note">
              Showing the first 1 MiB. Editing is disabled for partial files.
            </p>
          )}
          <HtmlView
            source={textValue}
            sandbox={name}
            basePath={path}
            revision={revision}
            active={!hidden}
            resolveImage={resolveImage}
          />
        </>
      );
    }
    if (content.truncated) {
      return (
        <>
          <p className="desktop-partial-note">
            Showing the first 1 MiB. Editing is disabled for partial files.
          </p>
          <pre>{content.text}</pre>
        </>
      );
    }
    return (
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
    );
  };

  return (
    <section
      className="desktop-editor"
      hidden={hidden}
      aria-label="File preview"
      onKeyDown={(event) => {
        if (event.defaultPrevented) return;
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
          event.preventDefault();
          void commit();
        }
      }}
    >
      {renderToolbar(false)}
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
        !fullscreen ? (
          <img
            className="desktop-preview-image"
            src={content.image}
            alt={path.split("/").pop()}
            onError={() => setError("This image could not be displayed.")}
          />
        ) : null
      ) : content.text === null ? (
        <p>
          {content.truncated ? "File too large for preview." : "Binary file."} Use Download in
          Explorer to save it.
        </p>
      ) : !fullscreen ? (
        renderDocumentBody()
      ) : null}
      {fullscreen && (
        <dialog
          ref={fullscreenDialog}
          className="appdialog markdown-fullscreen-dialog"
          aria-labelledby={fullscreenId}
          onClose={(event) => {
            if (event.currentTarget.open) return;
            setFullscreen(false);
            if (fullscreenFocusFrame.current !== null) {
              cancelAnimationFrame(fullscreenFocusFrame.current);
            }
            fullscreenFocusFrame.current = requestAnimationFrame(() => {
              fullscreenFocusFrame.current = null;
              if (!document.activeElement || document.activeElement === document.body) {
                fullscreenTrigger.current?.focus({ preventScroll: true });
              }
            });
          }}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
              event.preventDefault();
              event.stopPropagation();
              void commit();
            }
          }}
          {...fullscreenBackdrop}
        >
          {renderToolbar(true)}
          {error && (
            <ErrorBanner title="File error">
              <p>{error}</p>
            </ErrorBanner>
          )}
          <div className="markdown-fullscreen-body">
            {content?.image ? (
              <img
                className="desktop-preview-image"
                src={content.image}
                alt={path.split("/").pop()}
                onError={() => setError("This image could not be displayed.")}
              />
            ) : (
              renderDocumentBody()
            )}
          </div>
        </dialog>
      )}
    </section>
  );
}
