import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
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
const POPUP_COMPACT_WIDTH_PX = 300;
const POPUP_MIN_WIDTH_PX = 160;
const POPUP_GAP_PX = 2;
const POPUP_MARGIN_PX = 8;

interface PopupPlacement {
  left: number;
  width: number;
  maxHeight: number;
  top?: number;
  bottom?: number;
  above: boolean;
  alignRight: boolean;
}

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

function computePopupPlacement(anchor: DOMRect, stage: DOMRect): PopupPlacement {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const boundsLeft = Math.max(0, stage.left);
  const boundsRight = Math.min(viewportWidth, stage.right);
  const boundsTop = Math.max(0, stage.top);
  const boundsBottom = Math.min(viewportHeight, stage.bottom);

  const preferredWidth =
    viewportWidth <= 720 ? Math.min(POPUP_COMPACT_WIDTH_PX, viewportWidth - 72) : POPUP_WIDTH_PX;
  const availableWidth = Math.max(
    POPUP_MIN_WIDTH_PX,
    boundsRight - boundsLeft - POPUP_MARGIN_PX * 2,
  );
  const width = Math.min(preferredWidth, availableWidth);

  const spaceBelow = boundsBottom - anchor.bottom - POPUP_GAP_PX - POPUP_MARGIN_PX;
  const spaceAbove = anchor.top - POPUP_GAP_PX - POPUP_MARGIN_PX - boundsTop;
  const placeBelow = spaceBelow >= POPUP_MAX_HEIGHT_PX || spaceBelow >= spaceAbove;
  const maxHeight = Math.min(
    POPUP_MAX_HEIGHT_PX,
    Math.max(0, placeBelow ? spaceBelow : spaceAbove),
  );

  const spaceRight = boundsRight - anchor.left - POPUP_MARGIN_PX;
  const alignRight = spaceRight < width && anchor.left - boundsLeft > width;
  let left = alignRight ? anchor.left - width : anchor.left;
  const minLeft = boundsLeft + POPUP_MARGIN_PX;
  const maxLeft = Math.max(minLeft, boundsRight - POPUP_MARGIN_PX - width);
  left = Math.min(Math.max(left, minLeft), maxLeft);

  return {
    left,
    width,
    maxHeight,
    top: placeBelow ? anchor.bottom + POPUP_GAP_PX : undefined,
    bottom: placeBelow ? undefined : viewportHeight - anchor.top + POPUP_GAP_PX,
    above: !placeBelow,
    alignRight,
  };
}

const px = (value: number) => `${Math.round(value * 100) / 100}px`;

function fixedContainingBlock(host: HTMLElement): DOMRect | null {
  let node: HTMLElement | null = host;
  while (node && node !== document.documentElement) {
    const style = getComputedStyle(node);
    if (
      style.transform !== "none" ||
      style.filter !== "none" ||
      style.perspective !== "none" ||
      (style.contain !== "none" && style.contain !== "") ||
      style.willChange.split(",").some((value) => value.trim() === "transform")
    ) {
      const rect = node.getBoundingClientRect();
      return new DOMRect(
        rect.left + node.clientLeft,
        rect.top + node.clientTop,
        node.clientWidth,
        node.clientHeight,
      );
    }
    if (node === document.body) break;
    node = node.parentElement;
  }
  return null;
}

/** Fixed positioning is relative to the viewport unless a transformed/clipping ancestor becomes its containing block (such as the drawer during its entrance animation). */
function placementInContainingBlock(placement: PopupPlacement, host: HTMLElement): PopupPlacement {
  const block = fixedContainingBlock(host);
  if (!block) return placement;
  const blockBottom = block.top + block.height;
  return {
    ...placement,
    left: placement.left - block.left,
    top: placement.top === undefined ? undefined : placement.top - block.top,
    bottom:
      placement.bottom === undefined
        ? undefined
        : blockBottom - (window.innerHeight - placement.bottom),
  };
}

function popupRule(selector: string, placement: PopupPlacement): string {
  return `${selector} { position: fixed; left: ${px(placement.left)}; top: ${
    placement.top === undefined ? "auto" : px(placement.top)
  }; bottom: ${
    placement.bottom === undefined ? "auto" : px(placement.bottom)
  }; width: ${px(placement.width)}; max-height: ${px(placement.maxHeight)}; visibility: visible; }`;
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
  const stageRef = useRef<HTMLDivElement>(null);
  const caretOriginRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const diagnosticsRef = useRef<HTMLDivElement>(null);
  const statusBtnRef = useRef<HTMLButtonElement>(null);

  const [cursor, setCursor] = useState(0);
  const [completion, setCompletion] = useState<CompletionResult | null>(null);
  const [activeCompletion, setActiveCompletion] = useState(0);
  const activeItem = completion?.items[activeCompletion];
  useLayoutEffect(() => {
    const list = listRef.current;
    const option = activeOptionRef.current;
    if (!completion || !list || !option) return;
    const listRect = list.getBoundingClientRect();
    const optionRect = option.getBoundingClientRect();
    if (optionRect.top < listRect.top) list.scrollTop -= listRect.top - optionRect.top;
    else if (optionRect.bottom > listRect.bottom) list.scrollTop += optionRect.bottom - listRect.bottom;
  }, [activeCompletion, activeItem, completion]);
  const [popupAbove, setPopupAbove] = useState(false);
  const [popupAlignRight, setPopupAlignRight] = useState(false);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    // Prefer a top-layer native <dialog>, then the nearest dialog-role container such as the Advanced drawer, so the popup stays in the modal's ARIA subtree.
    setPortalTarget(
      stage.closest("dialog") ??
        stage.closest<HTMLElement>('[role="dialog"]') ??
        document.body,
    );
  }, []);
  const portalClass = useMemo(
    () => `yaml-completions-portal-${id.replace(/[^a-zA-Z0-9_-]/g, "")}`,
    [id],
  );
  const popupSheet = useMemo(() => {
    if (
      typeof CSSStyleSheet === "undefined" ||
      typeof document === "undefined" ||
      !("adoptedStyleSheets" in document)
    ) {
      return null;
    }
    try {
      return new CSSStyleSheet();
    } catch {
      return null;
    }
  }, []);
  useLayoutEffect(() => {
    if (!popupSheet) return;
    if (!document.adoptedStyleSheets.includes(popupSheet)) {
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, popupSheet];
    }
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (sheet) => sheet !== popupSheet,
      );
    };
  }, [popupSheet]);
  const applyPopupPlacement = useCallback(
    (placement: PopupPlacement) => {
      if (popupSheet) {
        popupSheet.replaceSync(popupRule(`.yaml-completions.${portalClass}`, placement));
        return;
      }
      const popup = popupRef.current;
      if (!popup) return;
      popup.style.position = "fixed";
      popup.style.left = px(placement.left);
      popup.style.top = placement.top === undefined ? "auto" : px(placement.top);
      popup.style.bottom = placement.bottom === undefined ? "auto" : px(placement.bottom);
      popup.style.width = px(placement.width);
      popup.style.maxHeight = px(placement.maxHeight);
      popup.style.visibility = "visible";
    },
    [popupSheet, portalClass],
  );
  const [formatError, setFormatError] = useState<string | null>(null);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);

  // The editor speaks LF internally (DOM offsets, transforms, analysis), so a CRLF value from a caller is normalized here rather than at each call site.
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

  useLayoutEffect(() => {
    if (!completion || completion.items.length === 0 || !portalTarget) return;
    const anchor = caretOriginRef.current;
    const stage = stageRef.current;
    if (!anchor || !stage) return;
    const place = () => {
      const stageRect = stage.getBoundingClientRect();
      if (stageRect.width <= 0 || stageRect.height <= 0) return;
      const anchorRect = anchor.getBoundingClientRect();
      const visibleTop = Math.max(0, stageRect.top);
      const visibleBottom = Math.min(window.innerHeight, stageRect.bottom);
      if (anchorRect.bottom <= visibleTop || anchorRect.top >= visibleBottom) {
        setCompletion(null);
        return;
      }
      const placement = placementInContainingBlock(
        computePopupPlacement(anchorRect, stageRect),
        portalTarget,
      );
      applyPopupPlacement(placement);
      setPopupAbove(placement.above);
      setPopupAlignRight(placement.alignRight);
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("animationend", place, true);
    document.addEventListener("transitionend", place, true);
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => place()) : null;
    observer?.observe(stage);
    observer?.observe(anchor);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("animationend", place, true);
      document.removeEventListener("transitionend", place, true);
      observer?.disconnect();
    };
  }, [applyPopupPlacement, completion, cursor, portalTarget, text]);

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
    portalClass,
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

      <div className="yaml-stage-wrap" ref={stageRef}>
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
                aria-controls={completion ? `${id}-completions` : undefined}
                aria-activedescendant={
                  completion && activeItem ? `${id}-opt-${activeCompletion}` : undefined
                }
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
                <>
                  <div className="yaml-caret-mirror">
                    <span className="yaml-caret-prefix" aria-hidden="true">
                      {text.slice(0, cursor)}
                    </span>
                    <div className="yaml-caret-origin" ref={caretOriginRef} />
                  </div>
                  {portalTarget &&
                    createPortal(
                      <div
                        ref={popupRef}
                        className={popupClasses}
                        onPointerDown={(event) => {
                          if (!(event.target as Element).closest(".yaml-completion-item")) {
                            event.preventDefault();
                          }
                        }}
                      >
                        <ul
                          ref={listRef}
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
                              <span className={`yaml-kind yaml-kind-${item.kind}`}>
                                {item.kind}
                              </span>
                              <code className="yaml-completion-label">{item.label}</code>
                              {item.required && <span className="badge accent">required</span>}
                              {item.detail && (
                                <span className="yaml-completion-detail">{item.detail}</span>
                              )}
                            </li>
                          ))}
                        </ul>
                        {activeItem.description && (
                          <div className="yaml-completions-doc">{activeItem.description}</div>
                        )}
                      </div>,
                      portalTarget,
                    )}
                </>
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
