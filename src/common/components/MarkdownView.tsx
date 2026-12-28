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

function baseDirOf(filePath: string): string {
  const index = filePath.lastIndexOf("/");
  return index > 0 ? filePath.slice(0, index) : "";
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
  const mountedRef = useRef(true);
  const inFlightRef = useRef(new Set<string>());
  const basePathRef = useRef(basePath);
  const interactiveTasks = Boolean(onToggleTask);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    basePathRef.current = basePath;
    inFlightRef.current.clear();
    setImages(new Map());
  }, [basePath]);

  const parsed = useMemo(
    () => parseMarkdownDocument(source, { basePath, resolvedImages: images, interactiveTasks }),
    [source, basePath, images, interactiveTasks],
  );

  useEffect(() => {
    if (!resolveImage || !parsed.imagePaths.length) return;
    const currentBase = basePath;
    const baseDir = currentBase ? baseDirOf(currentBase) : "";
    for (const path of parsed.imagePaths) {
      if (images.has(path) || inFlightRef.current.has(path)) continue;
      inFlightRef.current.add(path);
      const record = (result: string | null) => {
        inFlightRef.current.delete(path);
        if (!mountedRef.current || basePathRef.current !== currentBase) return;
        setImages((current) => {
          if (current.get(path) === result && current.has(path)) return current;
          const next = new Map(current);
          next.set(path, result);
          return next;
        });
      };
      void resolveImage(path)
        .then(async (dataUrl) => {
          if (dataUrl) return record(dataUrl);
          if (baseDir && path.startsWith("/") && !path.startsWith(`${baseDir}/`)) {
            const fallback = await resolveImage(`${baseDir}${path}`).catch(() => null);
            return record(fallback);
          }
          record(null);
        })
        .catch(async () => {
          if (baseDir && path.startsWith("/") && !path.startsWith(`${baseDir}/`)) {
            const fallback = await resolveImage(`${baseDir}${path}`).catch(() => null);
            return record(fallback);
          }
          record(null);
        });
    }
  }, [parsed.imagePaths, resolveImage, images, basePath]);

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
