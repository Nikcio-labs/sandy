import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from "react";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import Icon from "../../../common/components/Icon";
import { openUrl } from "../../../common/platform";
import type { DiagnosticSeverity, SbxEnvAnalysis, YamlDiagnostic } from "../yaml/analyze";
import {
  getCursorFieldInfo,
  getYamlCompletions,
  type CompletionItem,
  type CompletionResult,
} from "../yaml/autocomplete";
import { tokenizeYaml } from "../yaml/highlight";
import { SBXENV_DOCS_URL } from "../yaml/schema";
import {
  SBXENV_SNIPPETS,
  SNIPPET_GROUPS,
  applySmartIndent,
  applyTabIndent,
  formatSbxEnvYaml,
  insertSbxSnippet,
  offsetForLineCol,
  toggleLineComment,
  toggleWorkspaceCloneMode,
  type EditTransformResult,
} from "../yaml/utilities";
import "./YamlEditor.css";

export interface YamlEditorHandle {
  jumpToLine: (line: number, col?: number) => void;
  focus: () => void;
}

export interface YamlEditorProps {
  ref?: Ref<YamlEditorHandle>;
  templateName: string;
  value: string;
  savedValue: string;
  analysis: SbxEnvAnalysis;
  saving: boolean;
  saveError: string | null;
  onChange: (next: string) => void;
  onSave: () => void;
  onRevert: () => void;
  onCopy: () => void;
  onDismissError: () => void;
}

const LINE_HEIGHT_PX = 22;

function lineColAtOffset(text: string, offset: number): { line: number; col: number } {
  const safe = Math.max(0, Math.min(offset, text.length));
  const before = text.slice(0, safe);
  const lastNewline = before.lastIndexOf("\n");
  const line = before.split("\n").length;
  const col = safe - lastNewline;
  return { line, col };
}

function severityRank(severity: DiagnosticSeverity): number {
  if (severity === "error") return 3;
  if (severity === "warning") return 2;
  return 1;
}

export function YamlEditor({
  ref,
  templateName,
  value,
  savedValue,
  analysis,
  saving,
  saveError,
  onChange,
  onSave,
  onRevert,
  onCopy,
  onDismissError,
}: YamlEditorProps) {
  const id = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const insertMenuRef = useRef<HTMLDivElement>(null);

  const [cursor, setCursor] = useState(0);
  const [completion, setCompletion] = useState<CompletionResult | null>(null);
  const [activeCompletion, setActiveCompletion] = useState(0);
  const [insertOpen, setInsertOpen] = useState(false);
  const [formatError, setFormatError] = useState<string | null>(null);
  const [showDiagnostics, setShowDiagnostics] = useState(true);

  const dirty = value !== savedValue;
  const canSave = dirty && !saving && analysis.errorCount === 0;
  const hasWorkspace = Boolean(analysis.summary.workspace);

  const lines = useMemo(() => value.split("\n"), [value]);
  const tokenizedLines = useMemo(() => tokenizeYaml(value), [value]);
  const { line: activeLine, col: activeCol } = useMemo(
    () => lineColAtOffset(value, cursor),
    [value, cursor],
  );
  const fieldInfo = useMemo(() => getCursorFieldInfo(value, cursor), [value, cursor]);

  const lineSeverity = useMemo(() => {
    const map = new Map<number, DiagnosticSeverity>();
    for (const diag of analysis.diagnostics) {
      const prev = map.get(diag.line);
      if (!prev || severityRank(diag.severity) > severityRank(prev)) {
        map.set(diag.line, diag.severity);
      }
    }
    return map;
  }, [analysis.diagnostics]);

  const scrollLineIntoView = useCallback((line: number) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const lineTop = (line - 1) * LINE_HEIGHT_PX;
    const lineBottom = lineTop + LINE_HEIGHT_PX + 28;
    if (lineTop < scroller.scrollTop) {
      scroller.scrollTop = Math.max(0, lineTop - LINE_HEIGHT_PX * 2);
    } else if (lineBottom > scroller.scrollTop + scroller.clientHeight) {
      scroller.scrollTop = Math.max(0, lineBottom - scroller.clientHeight + LINE_HEIGHT_PX);
    }
  }, []);

  const applyTransform = useCallback(
    (result: EditTransformResult, openSuggestions = false) => {
      onChange(result.content);
      setCursor(result.selectionStart);
      setFormatError(null);
      if (!openSuggestions) setCompletion(null);
      const { line } = lineColAtOffset(result.content, result.selectionStart);
      requestAnimationFrame(() => {
        const area = textareaRef.current;
        if (!area) return;
        area.focus({ preventScroll: true });
        area.setSelectionRange(result.selectionStart, result.selectionEnd);
        scrollLineIntoView(line);
      });
    },
    [onChange, scrollLineIntoView],
  );

  const jumpToLine = useCallback(
    (line: number, col = 1) => {
      const offset = offsetForLineCol(value, line, col);
      setCursor(offset);
      setCompletion(null);
      requestAnimationFrame(() => {
        const area = textareaRef.current;
        if (area) {
          area.focus({ preventScroll: true });
          area.setSelectionRange(offset, offset);
        }
        if (scrollRef.current) {
          scrollRef.current.scrollTop = Math.max(0, (line - 4) * LINE_HEIGHT_PX);
        }
      });
    },
    [value],
  );

  useImperativeHandle(
    ref,
    () => ({
      jumpToLine,
      focus: () => textareaRef.current?.focus(),
    }),
    [jumpToLine],
  );

  // Close the Insert menu on outside pointerdown or Escape (before closing the drawer).
  useEffect(() => {
    if (!insertOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!insertMenuRef.current?.contains(event.target as Node)) {
        setInsertOpen(false);
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setInsertOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [insertOpen]);

  const refreshCompletions = useCallback(
    (nextSource: string, nextCursor: number) => {
      const result = getYamlCompletions(nextSource, nextCursor, analysis.declaredArgs);
      setCompletion(result);
      setActiveCompletion(0);
    },
    [analysis.declaredArgs],
  );

  const acceptCompletion = useCallback(
    (item: CompletionItem) => {
      if (!completion) return;
      const before = value.slice(0, completion.replaceFrom);
      const after = value.slice(completion.replaceTo);
      const nextContent = `${before}${item.insertText}${after}`;
      const caret =
        completion.replaceFrom +
        (item.cursorOffset !== undefined ? item.cursorOffset : item.insertText.length);
      applyTransform({ content: nextContent, selectionStart: caret, selectionEnd: caret });
    },
    [applyTransform, completion, value],
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const area = event.currentTarget;
    const mod = event.metaKey || event.ctrlKey;

    // Save shortcut: Ctrl/Cmd+S
    if (mod && event.key.toLowerCase() === "s") {
      event.preventDefault();
      if (canSave) onSave();
      return;
    }

    // Explicit autocomplete trigger: Ctrl+Space
    if (event.ctrlKey && event.code === "Space") {
      event.preventDefault();
      refreshCompletions(value, area.selectionStart);
      return;
    }

    // Toggle line comment: Ctrl/Cmd+/
    if (mod && event.key === "/") {
      event.preventDefault();
      applyTransform(toggleLineComment(value, area.selectionStart, area.selectionEnd));
      return;
    }

    // Autocomplete popup keyboard controls
    if (completion && completion.items.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveCompletion((prev) => (prev + 1) % completion.items.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveCompletion(
          (prev) => (prev - 1 + completion.items.length) % completion.items.length,
        );
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        const chosen = completion.items[Math.min(activeCompletion, completion.items.length - 1)];
        if (chosen) acceptCompletion(chosen);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setCompletion(null);
        return;
      }
    }

    // Tab / Shift+Tab indentation
    if (event.key === "Tab") {
      event.preventDefault();
      applyTransform(applyTabIndent(value, area.selectionStart, area.selectionEnd, event.shiftKey));
      return;
    }

    // Smart YAML auto-indent on Enter
    if (event.key === "Enter" && !mod && !event.altKey) {
      event.preventDefault();
      applyTransform(applySmartIndent(value, area.selectionStart, area.selectionEnd));
    }
  };

  const handleChange = (nextValue: string, nextCursor: number) => {
    onChange(nextValue);
    setCursor(nextCursor);
    setFormatError(null);
    const lineStart = nextValue.lastIndexOf("\n", nextCursor - 1) + 1;
    const before = nextValue.slice(lineStart, nextCursor);
    const shouldSuggest =
      /\$\{\{[^}]*$/.test(before) ||
      /\$[A-Za-z_]*$/.test(before) ||
      /:\s+\S*$/.test(before) ||
      /^\s*(?:-\s+)?[A-Za-z_][A-Za-z0-9_-]*$/.test(before);
    if (shouldSuggest) {
      refreshCompletions(nextValue, nextCursor);
    } else {
      setCompletion(null);
    }
  };

  const handleFormat = () => {
    const result = formatSbxEnvYaml(value);
    if ("error" in result) {
      setFormatError(result.error);
      return;
    }
    setFormatError(null);
    if (result.content !== value) {
      applyTransform({ content: result.content, selectionStart: 0, selectionEnd: 0 });
      requestAnimationFrame(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = 0;
          scrollRef.current.scrollLeft = 0;
        }
      });
    }
  };

  const handleInsertSnippet = (snippetId: string) => {
    const result = insertSbxSnippet(value, snippetId);
    setInsertOpen(false);
    if (result) applyTransform(result);
  };

  const handleToggleClone = () => {
    const result = toggleWorkspaceCloneMode(value);
    setInsertOpen(false);
    if (result) applyTransform(result);
  };

  const handleApplyFix = (diag: YamlDiagnostic) => {
    if (!diag.fix) return;
    const next = diag.fix.apply(value);
    const pos = Math.min(diag.from, next.length);
    applyTransform({ content: next, selectionStart: pos, selectionEnd: pos });
  };

  const activeIdx = completion ? Math.min(activeCompletion, completion.items.length - 1) : 0;
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform);
  const saveKeyHint = isMac ? "⌘S" : "Ctrl+S";

  return (
    <section className="yaml-editor-panel" aria-label={`Environment YAML for ${templateName}`}>
      <div className="yaml-toolbar">
        <div className="yaml-toolbar-title">
          {analysis.errorCount === 0 && analysis.warningCount === 0 ? (
            <span className="badge green">
              <Icon name="check" size={12} /> Valid schema
            </span>
          ) : (
            <button
              type="button"
              className={
                analysis.errorCount > 0 ? "badge danger yaml-status-btn" : "badge accent yaml-status-btn"
              }
              aria-expanded={showDiagnostics}
              onClick={() => setShowDiagnostics((open) => !open)}
            >
              {analysis.errorCount > 0
                ? `${analysis.errorCount} ${analysis.errorCount === 1 ? "error" : "errors"}`
                : `${analysis.warningCount} ${analysis.warningCount === 1 ? "warning" : "warnings"}`}
              {analysis.errorCount > 0 && analysis.warningCount > 0
                ? ` · ${analysis.warningCount} ${analysis.warningCount === 1 ? "warning" : "warnings"}`
                : ""}
            </button>
          )}
          {dirty && <span className="badge accent">Unsaved changes</span>}
        </div>

        <div className="yaml-toolbar-actions">
          <div className="yaml-insert-wrap" ref={insertMenuRef}>
            <button
              type="button"
              className="btn small"
              aria-haspopup="menu"
              aria-expanded={insertOpen}
              onClick={() => setInsertOpen((open) => !open)}
            >
              <Icon name="plus" size={14} /> Insert section
            </button>
            {insertOpen && (
              <div className="yaml-insert-menu" role="menu" aria-label="Insert sbxenv.yaml section">
                {hasWorkspace && (
                  <div className="yaml-insert-group">
                    <div className="yaml-insert-group-label">Quick transform</div>
                    <button
                      type="button"
                      role="menuitem"
                      className="yaml-insert-item"
                      onClick={handleToggleClone}
                    >
                      <strong>
                        {analysis.summary.workspaceClone
                          ? "Switch workspace to direct mount"
                          : "Switch workspace to clone mode"}
                      </strong>
                      <small>
                        {analysis.summary.workspaceClone
                          ? "Simplify workspace back to a path string"
                          : "Convert workspace to `{ path, clone: true }`"}
                      </small>
                    </button>
                  </div>
                )}
                {SNIPPET_GROUPS.map((group) => (
                  <div className="yaml-insert-group" key={group}>
                    <div className="yaml-insert-group-label">{group}</div>
                    {SBXENV_SNIPPETS.filter((item) => item.group === group).map((snippet) => (
                      <button
                        type="button"
                        role="menuitem"
                        key={snippet.id}
                        className="yaml-insert-item"
                        onClick={() => handleInsertSnippet(snippet.id)}
                      >
                        <strong>{snippet.label}</strong>
                        <small>{snippet.detail}</small>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn small"
            title="Normalize indentation and canonical sbxenv.yaml key order"
            onClick={handleFormat}
          >
            <Icon name="code" size={14} /> Format
          </button>

          <button type="button" className="btn small" onClick={onCopy}>
            <Icon name="clipboard" size={14} /> Copy YAML
          </button>

          {dirty && (
            <button
              type="button"
              className="btn small"
              disabled={saving}
              onClick={() => {
                setCompletion(null);
                setFormatError(null);
                onRevert();
              }}
            >
              Revert
            </button>
          )}

          <button
            type="button"
            className="btn small primary"
            disabled={!canSave}
            title={
              analysis.errorCount > 0
                ? "Resolve YAML errors before saving"
                : dirty
                  ? `Save changes (${saveKeyHint})`
                  : "No unsaved changes"
            }
            onClick={onSave}
          >
            {saving ? <span className="spinner" aria-hidden="true" /> : <Icon name="check" size={14} />}
            {saving ? "Saving…" : "Save YAML"}
          </button>
        </div>
      </div>

      {saveError && (
        <div className="yaml-banner">
          <ErrorBanner
            title="Couldn’t save environment YAML."
            actionLabel="Dismiss"
            onAction={onDismissError}
          >
            <p>{saveError}</p>
          </ErrorBanner>
        </div>
      )}

      {formatError && (
        <div className="yaml-banner">
          <ErrorBanner
            title="Couldn’t format YAML."
            actionLabel="Dismiss"
            onAction={() => setFormatError(null)}
          >
            <p>{formatError}</p>
          </ErrorBanner>
        </div>
      )}

      <div className="yaml-scroll" ref={scrollRef}>
        <div className="yaml-canvas">
          <div className="yaml-gutter" aria-hidden="true">
            {lines.map((_, index) => {
              const lineNum = index + 1;
              const sev = lineSeverity.get(lineNum);
              const classes = [
                "yaml-gutter-line",
                lineNum === activeLine ? "active" : "",
                sev ? `sev-${sev}` : "",
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <div
                  key={lineNum}
                  className={classes}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    jumpToLine(lineNum, 1);
                  }}
                >
                  <span className="yaml-gutter-dot" />
                  <span>{lineNum}</span>
                </div>
              );
            })}
          </div>

          <div className="yaml-code-layer">
            <pre className="yaml-highlight" aria-hidden="true">
              {tokenizedLines.map((tokens, index) => {
                const lineNum = index + 1;
                const sev = lineSeverity.get(lineNum);
                const lineClass = [
                  "yaml-line",
                  lineNum === activeLine ? "active" : "",
                  sev ? `sev-${sev}` : "",
                ]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <div className={lineClass} key={lineNum}>
                    {tokens.length === 0
                      ? " "
                      : tokens.map((token, tIdx) => (
                          <span className={`yaml-tok-${token.kind}`} key={tIdx}>
                            {token.text}
                          </span>
                        ))}
                  </div>
                );
              })}
            </pre>

            <textarea
              ref={textareaRef}
              className="yaml-input"
              aria-label={`Saved YAML for ${templateName}`}
              aria-describedby={`${id}-inspector`}
              aria-autocomplete="list"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              wrap="off"
              value={value}
              onChange={(event) => handleChange(event.target.value, event.target.selectionStart)}
              onKeyDown={handleKeyDown}
              onClick={(event) => {
                setCursor(event.currentTarget.selectionStart);
                setCompletion(null);
              }}
              onKeyUp={(event) => {
                setCursor(event.currentTarget.selectionStart);
              }}
              onSelect={(event) => {
                setCursor(event.currentTarget.selectionStart);
              }}
              onBlur={() => {
                setCompletion(null);
              }}
            />
          </div>
        </div>
      </div>

      {completion && completion.items.length > 0 && (
        <div className="yaml-completions">
          <div className="yaml-completions-head">
            <span>
              Suggestions{" "}
              <small>
                (<code>Tab</code> / <code>Enter</code> to insert · <code>↑↓</code> move ·{" "}
                <code>Esc</code> close)
              </small>
            </span>
            <button
              type="button"
              className="textbtn yaml-completions-close"
              onMouseDown={(event) => {
                event.preventDefault();
                setCompletion(null);
              }}
            >
              Close
            </button>
          </div>
          <ul
            id={`${id}-completions`}
            role="listbox"
            aria-label="YAML autocomplete suggestions"
            className="yaml-completions-list"
          >
            {completion.items.slice(0, 8).map((item, idx) => (
              <li
                key={`${item.kind}-${item.label}`}
                id={`${id}-opt-${idx}`}
                role="option"
                aria-selected={idx === activeIdx}
                className={idx === activeIdx ? "yaml-completion-item active" : "yaml-completion-item"}
                onPointerDown={(event) => {
                  event.preventDefault();
                  acceptCompletion(item);
                }}
                onPointerEnter={() => setActiveCompletion(idx)}
              >
                <span className="yaml-completion-main">
                  <span className={`yaml-kind yaml-kind-${item.kind}`}>{item.kind}</span>
                  <code className="yaml-completion-label">{item.label}</code>
                  {item.required && <span className="badge accent">required</span>}
                  {item.detail && <span className="yaml-completion-detail">{item.detail}</span>}
                </span>
                {item.description && (
                  <span className="yaml-completion-desc">{item.description}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="yaml-inspector-bar" id={`${id}-inspector`}>
        <div className="yaml-inspector-doc">
          {fieldInfo ? (
            <>
              <code className="yaml-inspector-path">{fieldInfo.pathLabel}</code>
              {fieldInfo.typeLabel && <span className="badge">{fieldInfo.typeLabel}</span>}
              {fieldInfo.required && <span className="badge accent">required</span>}
              {fieldInfo.defaultLabel && (
                <span className="yaml-inspector-default">default: {fieldInfo.defaultLabel}</span>
              )}
              {fieldInfo.description && (
                <span className="yaml-inspector-desc">{fieldInfo.description}</span>
              )}
            </>
          ) : (
            <span className="yaml-inspector-desc">
              Schema reference for <code>sbxenv.yaml</code> (schemaVersion 1)
            </span>
          )}
        </div>
        <div className="yaml-inspector-meta">
          <button
            type="button"
            className="textbtn yaml-suggest-btn"
            onMouseDown={(event) => {
              event.preventDefault();
              textareaRef.current?.focus();
              refreshCompletions(value, cursor);
            }}
          >
            Suggest
          </button>
          <span className="yaml-inspector-sep" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            className="textbtn yaml-docs-btn"
            onClick={() => void openUrl(SBXENV_DOCS_URL)}
          >
            Schema docs
          </button>
          <span className="yaml-inspector-sep" aria-hidden="true">
            ·
          </span>
          <span className="yaml-cursor-pos">
            Ln {activeLine}, Col {activeCol}
          </span>
        </div>
      </div>

      {showDiagnostics && analysis.diagnostics.length > 0 && (
        <div className="yaml-diagnostics" role="region" aria-label="YAML schema diagnostics">
          <ul className="yaml-diagnostics-list">
            {analysis.diagnostics.map((diag) => (
              <li key={diag.id} className={`yaml-diag yaml-diag-${diag.severity}`}>
                <button
                  type="button"
                  className="yaml-diag-jump"
                  onClick={() => jumpToLine(diag.line, diag.col)}
                >
                  <span className={`yaml-diag-badge yaml-diag-badge-${diag.severity}`}>
                    {diag.severity}
                  </span>
                  <code className="yaml-diag-loc">
                    Ln {diag.line}:{diag.col}
                  </code>
                  <span className="yaml-diag-msg">{diag.message}</span>
                </button>
                {diag.fix && (
                  <button
                    type="button"
                    className="btn small yaml-diag-fix"
                    onClick={() => handleApplyFix(diag)}
                  >
                    {diag.fix.label}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
