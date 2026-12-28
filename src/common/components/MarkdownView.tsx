import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import {
  handleMarkdownLinkClick,
  parseMarkdownDocument,
  slugifyHeading,
} from "../lib/markdown";
import { MermaidBlock } from "./MermaidBlock";
import "./MarkdownView.css";

function taskIndexFromTarget(target: EventTarget | null): number | null {
  if (!(target instanceof HTMLElement)) return null;
  const checkbox = target.closest<HTMLElement>('.md-check[id^="md-task-"]');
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
  const [images, setImages] = useState<Map<string, string | null>>(() => new Map());
  const interactiveTasks = Boolean(onToggleTask);

  const parsed = useMemo(
    () => parseMarkdownDocument(source, { basePath, resolvedImages: images, interactiveTasks }),
    [source, basePath, images, interactiveTasks],
  );

  useEffect(() => {
    if (!resolveImage || !parsed.imagePaths.length) return;
    const missing = parsed.imagePaths.filter((path) => !images.has(path));
    if (!missing.length) return;
    let active = true;
    for (const path of missing) {
      void resolveImage(path)
        .then((dataUrl) => {
          if (!active) return;
          setImages((current) => {
            if (current.has(path)) return current;
            const next = new Map(current);
            next.set(path, dataUrl);
            return next;
          });
        })
        .catch(() => {
          if (!active) return;
          setImages((current) => {
            if (current.has(path)) return current;
            const next = new Map(current);
            next.set(path, null);
            return next;
          });
        });
    }
    return () => {
      active = false;
    };
  }, [parsed.imagePaths, resolveImage, images]);

  useEffect(() => {
    if (!anchor || !anchor.trim() || !container.current) return;
    const allIds = [...container.current.querySelectorAll<HTMLElement>("[id]")];
    const targetId = `md-h-${slugifyHeading(anchor)}`;
    const target =
      allIds.find((node) => node.id === anchor) ??
      allIds.find((node) => node.id === targetId);
    if (target) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    }
  }, [anchor, anchorNonce, source, parsed.segments]);

  useLayoutEffect(() => {
    const idx = pendingTaskFocus.current;
    if (idx === null) return;
    pendingTaskFocus.current = null;
    const node = container.current?.querySelector<HTMLElement>(`#md-task-${idx}`);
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
