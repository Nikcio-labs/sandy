import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Icon from "../../common/components/Icon";
import { Explorer } from "./Explorer";
import { FilePreview, type Content, type PreviewMode } from "./FilePreview";
import { Ports } from "./Ports";
import "./Desktop.css";

const Console = lazy(() => import("./Console"));

type FixedTab = "Chat" | "Terminal" | "Ports";
type ActiveTab = FixedTab | `file:${string}`;

interface OpenFile {
  path: string;
  initialMode: PreviewMode;
  anchor?: string;
  anchorNonce?: number;
}

const FIXED_TABS: FixedTab[] = ["Chat", "Terminal", "Ports"];

function basename(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1) || path;
}

function matchesPath(openPath: string, targetPath: string, isFolder: boolean) {
  return (
    !!openPath &&
    (openPath === targetPath || (isFolder && openPath.startsWith(`${targetPath}/`)))
  );
}

export function Desktop({
  name,
  running,
  active,
  onDirty,
  onClose,
}: {
  name: string;
  running: boolean;
  active: boolean;
  onDirty: (value: boolean) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<ActiveTab>("Chat");
  const selectedTab = useRef<HTMLButtonElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const pendingTabFocus = useRef<{ path: string } | { fixed: true } | null>(null);
  const focusTab = useCallback(() => selectedTab.current?.focus(), []);
  const [terminalStarted, setTerminalStarted] = useState(false);
  const [portsStarted, setPortsStarted] = useState(false);
  const [showExplorer, setShowExplorer] = useState(true);
  const [openFiles, setOpenFiles] = useState<OpenFile[]>([]);
  const [dirtyFiles, setDirtyFiles] = useState<Set<string>>(() => new Set());
  const [dirtyWarning, setDirtyWarning] = useState<string | null>(null);
  const [cache] = useState(() => new Map<string, Content>());
  const anchorCounter = useRef(0);

  const selectedFile = tab.startsWith("file:") ? tab.slice("file:".length) : "";

  useEffect(() => {
    onDirty(dirtyFiles.size > 0);
  }, [dirtyFiles, onDirty]);

  useLayoutEffect(() => {
    const pending = pendingTabFocus.current;
    if (!pending) return;
    pendingTabFocus.current = null;
    if ("path" in pending) {
      const buttons =
        tabs.current?.querySelectorAll<HTMLButtonElement>(".desktop-file-tab-select") ?? [];
      const target = [...buttons].find((node) => node.title === pending.path);
      target?.focus({ preventScroll: true });
    } else {
      selectedTab.current?.focus({ preventScroll: true });
    }
  }, [openFiles, tab]);

  const setFileDirty = useCallback((path: string, isDirty: boolean) => {
    setDirtyFiles((current) => {
      if (current.has(path) === isDirty) return current;
      const next = new Set(current);
      if (isDirty) next.add(path);
      else next.delete(path);
      return next;
    });
    if (!isDirty) {
      setDirtyWarning((current) => (current === path ? null : current));
    }
  }, []);

  const openFileTab = useCallback(
    (path: string, initialMode: PreviewMode = "preview", anchor?: string) => {
      const nonce = anchor ? ++anchorCounter.current : undefined;
      setOpenFiles((current) => {
        const index = current.findIndex((item) => item.path === path);
        if (index === -1) {
          return [...current, { path, initialMode, anchor, anchorNonce: nonce }];
        }
        if (!anchor) return current;
        const next = [...current];
        next[index] = { ...next[index], anchor, anchorNonce: nonce };
        return next;
      });
      setTab(`file:${path}`);
    },
    [],
  );

  const closeFileTab = (path: string) => {
    if (dirtyFiles.has(path)) {
      setTab(`file:${path}`);
      setDirtyWarning(path);
      return;
    }
    const index = openFiles.findIndex((item) => item.path === path);
    if (index === -1) return;
    const active = document.activeElement;
    const focusedTab =
      active instanceof Element ? active.closest(".desktop-file-tab") : null;
    const focusedPath = focusedTab
      ?.querySelector(".desktop-file-tab-select")
      ?.getAttribute("title");
    const focusInClosingEditor =
      tab === `file:${path}` &&
      active instanceof Element &&
      !!active.closest(".desktop-editor:not([hidden])");
    const restoreFocus = focusedPath === path || focusInClosingEditor;
    const next = openFiles.filter((item) => item.path !== path);
    setOpenFiles(next);
    if (tab === `file:${path}`) {
      const neighbor = next[index] ?? next[index - 1];
      setTab(neighbor ? `file:${neighbor.path}` : "Chat");
    }
    if (restoreFocus) {
      const neighbor = next[index] ?? next[index - 1];
      if (neighbor) pendingTabFocus.current = { path: neighbor.path };
      else if (tab === `file:${path}`) pendingTabFocus.current = { fixed: true };
    }
  };

  const guardDisconnect = () => {
    const firstDirty = [...dirtyFiles][0];
    if (!firstDirty) {
      onClose();
      return;
    }
    setTab(`file:${firstDirty}`);
    setDirtyWarning(firstDirty);
  };

  const handleRenamed = (oldPath: string, newPath: string, isFolder: boolean) => {
    const prefix = `${oldPath}/`;
    const moved: [string, Content][] = [];
    for (const [key, value] of cache) {
      if (key === oldPath) {
        cache.delete(key);
        moved.push([newPath, value]);
      } else if (isFolder && key.startsWith(prefix)) {
        cache.delete(key);
        moved.push([`${newPath}${key.slice(oldPath.length)}`, value]);
      }
    }
    for (const [key, value] of moved) cache.set(key, value);

    const remap = (path: string) =>
      matchesPath(path, oldPath, isFolder)
        ? path === oldPath
          ? newPath
          : `${newPath}${path.slice(oldPath.length)}`
        : path;

    setOpenFiles((current) =>
      current.map((item) => {
        const updated = remap(item.path);
        return updated === item.path ? item : { ...item, path: updated };
      }),
    );
    setDirtyFiles((current) => {
      let changed = false;
      const next = new Set<string>();
      for (const path of current) {
        const updated = remap(path);
        if (updated !== path) changed = true;
        next.add(updated);
      }
      return changed ? next : current;
    });
    if (selectedFile && matchesPath(selectedFile, oldPath, isFolder)) {
      setTab(`file:${remap(selectedFile)}`);
    }
  };

  const handleDeleted = (deletedPath: string, isFolder: boolean) => {
    const prefix = `${deletedPath}/`;
    for (const key of cache.keys()) {
      if (key === deletedPath || (isFolder && key.startsWith(prefix))) {
        cache.delete(key);
      }
    }
    const remaining = openFiles.filter(
      (item) => !matchesPath(item.path, deletedPath, isFolder),
    );
    setOpenFiles(remaining);
    setDirtyFiles((current) => {
      const next = new Set(
        [...current].filter((path) => !matchesPath(path, deletedPath, isFolder)),
      );
      return next.size !== current.size ? next : current;
    });
    setDirtyWarning((current) =>
      current && matchesPath(current, deletedPath, isFolder) ? null : current,
    );
    if (selectedFile && matchesPath(selectedFile, deletedPath, isFolder)) {
      const fallback = remaining[remaining.length - 1];
      setTab(fallback ? `file:${fallback.path}` : "Chat");
    }
  };

  return (
    <>
      <header className="desktop-head">
        <button
          className="iconbtn"
          aria-label="Toggle explorer"
          aria-pressed={showExplorer}
          onClick={() => setShowExplorer(!showExplorer)}
        >
          <Icon name="folder" />
        </button>
        <h1 id="desktop-title" title={name}>
          Sandy Desktop · {name}
        </h1>
        <button className="btn small" onClick={guardDisconnect}>
          Disconnect
        </button>
      </header>
      {!running && (
        <p className="banner" role="alert">
          This sandbox isn’t running. Start it on the dashboard to resume.
        </p>
      )}
      <div className="desktop-workspace">
        {running && (
          <Explorer
            name={name}
            hidden={!showExplorer}
            active={active}
            selected={selectedFile}
            dirtyPaths={dirtyFiles}
            onPreview={(path) => openFileTab(path, "preview")}
            onCreatedFile={(path) => openFileTab(path, "text")}
            onRenamed={handleRenamed}
            onDeleted={handleDeleted}
            onGuardDirty={(targetPath, isFolder) => {
              const dirtyPath = [...dirtyFiles].find((item) =>
                matchesPath(item, targetPath, isFolder),
              );
              if (dirtyPath) {
                setTab(`file:${dirtyPath}`);
                setDirtyWarning(dirtyPath);
              }
            }}
          />
        )}
        <section className="desktop-pane" aria-label="Workspace">
          <div ref={tabs} className="desktop-tabs" role="group" aria-label="Desktop tabs">
            {FIXED_TABS.map((item) => (
              <button
                key={item}
                type="button"
                ref={tab === item ? selectedTab : null}
                aria-pressed={tab === item}
                onClick={() => {
                  if (item === "Terminal") setTerminalStarted(true);
                  if (item === "Ports") setPortsStarted(true);
                  setTab(item);
                }}
              >
                {item}
              </button>
            ))}
            {openFiles.length > 0 && (
              <div
                className="desktop-file-tabs"
                role="group"
                aria-label="Open files"
                onWheel={(event) => {
                  if (event.deltaY !== 0 && event.deltaX === 0) {
                    event.currentTarget.scrollLeft += event.deltaY;
                  }
                }}
              >
                {openFiles.map((item) => {
                  const fileTabId: ActiveTab = `file:${item.path}`;
                  const label = basename(item.path);
                  const isDirty = dirtyFiles.has(item.path);
                  const isActive = tab === fileTabId;
                  return (
                    <div
                      key={item.path}
                      className="desktop-file-tab"
                      data-active={isActive}
                      onAuxClick={(event) => {
                        if (event.button === 1) {
                          event.preventDefault();
                          closeFileTab(item.path);
                        }
                      }}
                    >
                      <button
                        type="button"
                        className="desktop-file-tab-select"
                        ref={isActive ? selectedTab : null}
                        aria-pressed={isActive}
                        title={item.path}
                        onClick={() => setTab(fileTabId)}
                      >
                        <span>
                          {label}
                          {isDirty ? " •" : ""}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="desktop-file-tab-close"
                        aria-label={`Close ${label}`}
                        title={`Close ${label}`}
                        onClick={() => closeFileTab(item.path)}
                      >
                        <Icon name="close" size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          {running && (
            <Suspense fallback={null}>
              <Console name={name} chat active={active && tab === "Chat"} onLeave={focusTab} />
              {terminalStarted && (
                <Console name={name} active={active && tab === "Terminal"} onLeave={focusTab} />
              )}
            </Suspense>
          )}
          {running && portsStarted && <Ports name={name} hidden={tab !== "Ports"} />}
          {openFiles.map((item) => (
            <FilePreview
              key={item.path}
              name={name}
              path={item.path}
              cache={cache}
              hidden={tab !== `file:${item.path}`}
              running={running}
              message={dirtyWarning === item.path}
              initialMode={item.initialMode}
              anchor={item.anchor}
              anchorNonce={item.anchorNonce}
              onOpenFile={(resolvedPath, anchor) => openFileTab(resolvedPath, "preview", anchor)}
              onDirty={(value) => setFileDirty(item.path, value)}
            />
          ))}
        </section>
      </div>
    </>
  );
}
