import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { useResolvedImages } from "../hooks/useResolvedImages";
import {
  findMarkdownAnchorTarget,
  handleMarkdownLinkClick,
  parseMarkdownDocument,
} from "../lib/markdown";
import { MermaidBlock } from "./MermaidBlock";
import "./MarkdownView.css";

function taskIndexFromTarget(target: EventTarget | null): number | null {
  if (!(target instanceof HTMLElement)) return null;
  const checkbox = target.closest<HTMLElement>(
    '.md-check[role="checkbox"][id^="md-task-"]',
  );
  if (!checkbox) return null;
  const parsed = Number(checkbox.id.slice("md-task-".length));
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function MarkdownView({
  source,
  basePath,
  resolveImage,
  onOpenFile,
  onToggleTask,
  anchor,
  anchorNonce,
  label = "Rendered markdown",
  className,
}: {
  source: string;
  basePath?: string;
  resolveImage?: (resolvedPath: string) => Promise<string | null>;
  onOpenFile?: (resolvedPath: string, anchor?: string) => void;
  onToggleTask?: (taskIndex: number) => void;
  anchor?: string;
  anchorNonce?: number;
  label?: string;
  className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const pendingTaskFocus = useRef<number | null>(null);
  const scrolledAnchor = useRef<string | null>(null);
  const interactiveTasks = Boolean(onToggleTask);

  const parse = useCallback(
    (resolvedImages: ReadonlyMap<string, string | null>) =>
      parseMarkdownDocument(source, { basePath, resolvedImages, interactiveTasks }),
    [source, basePath, interactiveTasks],
  );
  const parsed = useResolvedImages(parse, {
    scopeKey: basePath ?? "",
    basePath,
    resolveImage,
  });

  useEffect(() => {
    if (!anchor || !anchor.trim() || !container.current) {
      if (!anchor || !anchor.trim()) scrolledAnchor.current = null;
      return;
    }
    const key = `${anchor}\u0000${anchorNonce ?? ""}`;
    if (scrolledAnchor.current === key) return;
    const target = findMarkdownAnchorTarget(container.current, anchor);
    if (!target) return;
    scrolledAnchor.current = key;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }, [anchor, anchorNonce, parsed.segments]);

  useLayoutEffect(() => {
    const idx = pendingTaskFocus.current;
    if (idx === null) return;
    pendingTaskFocus.current = null;
    const node = container.current?.querySelector<HTMLElement>(
      `.md-check[role="checkbox"]#md-task-${idx}`,
    );
    node?.focus({ preventScroll: true });
  }, [parsed.segments, source]);

  const requestTaskFocus = (index: number) => {
    pendingTaskFocus.current = index;
    window.setTimeout(() => {
      if (pendingTaskFocus.current === index) pendingTaskFocus.current = null;
    }, 0);
  };

  const onBodyClick = (event: MouseEvent<HTMLElement>) => {
    if (onToggleTask) {
      const idx = taskIndexFromTarget(event.target);
      if (idx !== null) {
        event.preventDefault();
        requestTaskFocus(idx);
        onToggleTask(idx);
        return;
      }
    }
    handleMarkdownLinkClick(event, {
      container: container.current,
      basePath,
      onOpenFile,
    });
  };

  const onBodyKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!onToggleTask || (event.key !== " " && event.key !== "Enter")) return;
    const idx = taskIndexFromTarget(event.target);
    if (idx !== null) {
      event.preventDefault();
      requestTaskFocus(idx);
      onToggleTask(idx);
    }
  };

  const classes = [
    "markdown-view",
    interactiveTasks ? "md-tasks-interactive" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div ref={container} className={classes} tabIndex={0} role="region" aria-label={label}>
      {parsed.truncated && (
        <p className="markdown-truncated-note">
          Showing the first 250,000 characters in Markdown preview. Switch to Text to inspect the
          rest.
        </p>
      )}
      {source.trim() === "" ? (
        <p className="markdown-empty">Empty file.</p>
      ) : parsed.fallbackText !== undefined ? (
        <div className="markdown-body markdown-body-plain">{parsed.fallbackText}</div>
      ) : (
        <div className="markdown-body" onClick={onBodyClick} onKeyDown={onBodyKeyDown}>
          {parsed.segments.map((segment, index) =>
            segment.kind === "mermaid" ? (
              <MermaidBlock key={`m-${index}`} code={segment.code} />
            ) : (
              <div key={`h-${index}`} dangerouslySetInnerHTML={{ __html: segment.html }} />
            ),
          )}
        </div>
      )}
    </div>
  );
}
