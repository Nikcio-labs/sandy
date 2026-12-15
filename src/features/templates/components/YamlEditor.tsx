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
  getYamlCompletions,
  type CompletionItem,
  type CompletionResult,
} from "../yaml/autocomplete";
import { tokenizeYaml } from "../yaml/highlight";
import { SBXENV_DOCS_URL } from "../yaml/schema";
import {
  applySmartIndent,
  applyTabIndent,
  formatSbxEnvYaml,
  normalizeLineEndings,
  offsetForLineCol,
  toggleLineComment,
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
const POPUP_MAX_HEIGHT_PX = 260;
const POPUP_WIDTH_PX = 340;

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
  const activeOptionRef = useRef<HTMLLIElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const diagnosticsRef = useRef<HTMLDivElement>(null);
  const statusBtnRef = useRef<HTMLButtonElement>(null);

  const [cursor, setCursor] = useState(0);
  const [completion, setCompletion] = useState<CompletionResult | null>(null);
  const [activeCompletion, setActiveCompletion] = useState(0);
  const activeItem = completion?.items[activeCompletion];
  useEffect(() => {
    activeOptionRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeItem]);
  const [popupAbove, setPopupAbove] = useState(false);
  const [popupAlignRight, setPopupAlignRight] = useState(false);
  const [formatError, setFormatError] = useState<string | null>(null);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);

  // The editor speaks LF internally (DOM offsets, transforms, analysis), so a
  // CRLF value from a caller is normalized here rather than at each call site.
  const text = normalizeLineEndings(value);
  const savedText = normalizeLineEndings(savedValue);

  const dirty = text !== savedText;
  const canSave = dirty && !saving && analysis.errorCount === 0;

  const lines = useMemo(() => text.split("\n"), [text]);
  const tokenizedLines = useMemo(() => tokenizeYaml(text), [text]);
  const { line: activeLine, col: activeCol } = useMemo(
    () => lineColAtOffset(text, cursor),
    [text, cursor],
  );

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

  const updatePopupFlip = useCallback((nextText: string, nextCursor: number) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const { line, col } = lineColAtOffset(nextText, nextCursor);
    const caretBottom = 14 + line * LINE_HEIGHT_PX;
    const spaceBelow = scroller.scrollTop + scroller.clientHeight - caretBottom;
    const spaceAbove = caretBottom - LINE_HEIGHT_PX - scroller.scrollTop;
    setPopupAbove(spaceBelow < POPUP_MAX_HEIGHT_PX && spaceAbove > spaceBelow);

    const approxCharWidth = 8.1;
    const caretLeft = 48 + 16 + (col - 1) * approxCharWidth;
    const spaceRight = scroller.scrollLeft + scroller.clientWidth - caretLeft;
    setPopupAlignRight(spaceRight < POPUP_WIDTH_PX && caretLeft > POPUP_WIDTH_PX);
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
      const offset = offsetForLineCol(text, line, col);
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
    [text],
  );

  useImperativeHandle(
    ref,
    () => ({
      jumpToLine,
      focus: () => textareaRef.current?.focus(),
    }),
    [jumpToLine],
  );

  // Close the floating diagnostics popover on outside click or Escape (before closing the drawer).
  const showDiagnostics = diagnosticsOpen && analysis.diagnostics.length > 0;
  useEffect(() => {
    if (!showDiagnostics) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        !diagnosticsRef.current?.contains(target) &&
        !statusBtnRef.current?.contains(target)
      ) {
        setDiagnosticsOpen(false);
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setDiagnosticsOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [showDiagnostics]);

  const refreshCompletions = useCallback(
    (nextSource: string, nextCursor: number) => {
      const result = getYamlCompletions(nextSource, nextCursor, analysis.declaredArgs);
      if (result) updatePopupFlip(nextSource, nextCursor);
      setCompletion(result);
      setActiveCompletion(0);
    },
    [analysis.declaredArgs, updatePopupFlip],
  );

  const acceptCompletion = useCallback(
    (item: CompletionItem) => {
      if (!completion) return;
      const before = text.slice(0, completion.replaceFrom);
      const after = text.slice(completion.replaceTo);
      const nextContent = `${before}${item.insertText}${after}`;
      const caret =
        completion.replaceFrom +
        (item.cursorOffset !== undefined ? item.cursorOffset : item.insertText.length);
      applyTransform({ content: nextContent, selectionStart: caret, selectionEnd: caret });
    },
    [applyTransform, completion, text],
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
      refreshCompletions(text, area.selectionStart);
      return;
    }

    // Toggle line comment: Ctrl/Cmd+/
    if (mod && event.key === "/") {
      event.preventDefault();
      applyTransform(toggleLineComment(text, area.selectionStart, area.selectionEnd));
      return;
    }

    // Autocomplete overlay keyboard controls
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
        if (activeItem) acceptCompletion(activeItem);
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
      applyTransform(applyTabIndent(text, area.selectionStart, area.selectionEnd, event.shiftKey));
      return;
    }

    // Smart YAML auto-indent on Enter
    if (event.key === "Enter" && !mod && !event.altKey) {
      event.preventDefault();
      applyTransform(applySmartIndent(text, area.selectionStart, area.selectionEnd));
    }
  };

  const handleChange = (nextValue: string, nextCursor: number) => {
    const nextText = normalizeLineEndings(nextValue);
    onChange(nextText);
    setCursor(nextCursor);
    setFormatError(null);
    const lineStart = nextText.lastIndexOf("\n", nextCursor - 1) + 1;
    const before = nextText.slice(lineStart, nextCursor);
    const shouldSuggest =
      /\$\{\{[^}]*$/.test(before) ||
      /\$[A-Za-z_]*$/.test(before) ||
      /:\s+\S*$/.test(before) ||
      /^\s*(?:-\s+)?[A-Za-z_][A-Za-z0-9_-]*$/.test(before);
    if (shouldSuggest) {
      refreshCompletions(nextText, nextCursor);
    } else {
      setCompletion(null);
    }
  };

  const handleFormat = () => {
    const result = formatSbxEnvYaml(text);
    if ("error" in result) {
      setFormatError(result.error);
      return;
    }
    setFormatError(null);
    if (result.content !== text) {
      applyTransform({ content: result.content, selectionStart: 0, selectionEnd: 0 });
      requestAnimationFrame(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = 0;
          scrollRef.current.scrollLeft = 0;
        }
      });
    }
  };

  const handleApplyFix = (diag: YamlDiagnostic) => {
    if (!diag.fix) return;
    const next = diag.fix.apply(text);
    const pos = Math.min(diag.from, next.length);
    applyTransform({ content: next, selectionStart: pos, selectionEnd: pos });
  };

  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform);
  const saveKeyHint = isMac ? "⌘S" : "Ctrl+S";

  const popupClasses = [
    "yaml-completions",
    popupAbove ? "above" : "",
    popupAlignRight ? "align-right" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section className="yaml-editor-panel" aria-label={`Environment YAML for ${templateName}`}>
      <div className="yaml-toolbar">
        <div className="yaml-toolbar-title">
          {analysis.diagnostics.length === 0 ? (
            <span className="badge green">
              <Icon name="check" size={12} /> Valid schema
            </span>
          ) : (
            <button
              ref={statusBtnRef}
              type="button"
              className={
                analysis.errorCount > 0
                  ? "badge danger yaml-status-btn"
                  : analysis.warningCount > 0
                    ? "badge accent yaml-status-btn"
                    : "badge yaml-status-btn"
              }
              aria-expanded={showDiagnostics}
              aria-controls={`${id}-diagnostics`}
              onClick={() => setDiagnosticsOpen((open) => !open)}
            >
              {analysis.errorCount > 0
                ? `${analysis.errorCount} ${analysis.errorCount === 1 ? "error" : "errors"}`
                : analysis.warningCount > 0
                  ? `${analysis.warningCount} ${analysis.warningCount === 1 ? "warning" : "warnings"}`
                  : `${analysis.infoCount} ${analysis.infoCount === 1 ? "tip" : "tips"}`}
              {analysis.errorCount > 0 && analysis.warningCount > 0
                ? ` · ${analysis.warningCount} ${analysis.warningCount === 1 ? "warning" : "warnings"}`
                : ""}
            </button>
          )}
          {dirty && <span className="badge accent">Unsaved changes</span>}
        </div>

        <div className="yaml-toolbar-actions">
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

      <div className="yaml-stage-wrap">
        {saveError && (
          <div className="yaml-floating-banner">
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
          <div className="yaml-floating-banner">
            <ErrorBanner
              title="Couldn’t format YAML."
              actionLabel="Dismiss"
              onAction={() => setFormatError(null)}
            >
              <p>{formatError}</p>
            </ErrorBanner>
          </div>
        )}

        {showDiagnostics && (
          <div
            ref={diagnosticsRef}
            id={`${id}-diagnostics`}
            className="yaml-diagnostics-popover"
            role="region"
            aria-label="YAML schema diagnostics"
          >
            <div className="yaml-diagnostics-head">
              <span>
                Problems ({analysis.diagnostics.length})
              </span>
              <button
                type="button"
                className="textbtn yaml-diagnostics-close"
                onClick={() => setDiagnosticsOpen(false)}
              >
                Close
              </button>
            </div>
            <ul className="yaml-diagnostics-list">
              {analysis.diagnostics.map((diag) => (
                <li key={diag.id} className={`yaml-diag yaml-diag-${diag.severity}`}>
                  <button
                    type="button"
                    className="yaml-diag-jump"
                    onClick={() => {
                      setDiagnosticsOpen(false);
                      jumpToLine(diag.line, diag.col);
                    }}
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
                      if (sev) setDiagnosticsOpen(true);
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
                aria-autocomplete="list"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                wrap="off"
                value={text}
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

              {completion && activeItem && (
                <div className="yaml-caret-mirror">
                  <span className="yaml-caret-prefix" aria-hidden="true">
                    {text.slice(0, cursor)}
                  </span>
                  <div className="yaml-caret-origin">
                    <div className={popupClasses}>
                      <ul
                        id={`${id}-completions`}
                        role="listbox"
                        aria-label="YAML autocomplete suggestions"
                        className="yaml-completions-list"
                      >
                        {completion.items.map((item, idx) => (
                          <li
                            key={`${item.kind}-${item.label}`}
                            id={`${id}-opt-${idx}`}
                            role="option"
                            ref={idx === activeCompletion ? activeOptionRef : undefined}
                            aria-selected={idx === activeCompletion}
                            className={
                              idx === activeCompletion
                                ? "yaml-completion-item active"
                                : "yaml-completion-item"
                            }
                            onPointerDown={(event) => {
                              event.preventDefault();
                              acceptCompletion(item);
                            }}
                            onPointerMove={() => setActiveCompletion(idx)}
                          >
                            <span className={`yaml-kind yaml-kind-${item.kind}`}>{item.kind}</span>
                            <code className="yaml-completion-label">{item.label}</code>
                            {item.required && <span className="badge accent">required</span>}
                            {item.detail && (
                              <span className="yaml-completion-detail">{item.detail}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                      {activeItem?.description && (
                        <div className="yaml-completions-doc">{activeItem.description}</div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="yaml-inspector-bar">
        <div className="yaml-inspector-meta">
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
    </section>
  );
}
