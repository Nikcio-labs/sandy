import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ErrorBanner } from "../../common/components/ErrorBanner";
import Icon from "../../common/components/Icon";
import {
  handleMenuKeyDown,
  useAnchoredMenu,
  useMenuDismiss,
} from "../../common/components/useAnchoredMenu";
import { useMountedRef } from "../../common/hooks/useMountedRef";
import { onDesktopDrop } from "../../common/platform";
import { download, folder, upload } from "../../domain/desktop";
import {
  ExplorerDialog,
  matchesPath,
  type ExplorerDialogState,
  type ExplorerEntry,
} from "./ExplorerDialog";
import { PropertiesDialog } from "./PropertiesDialog";
import "../../common/components/SelectField.css";

type DirectoryListing = Awaited<ReturnType<typeof folder>>;

interface ExplorerProps {
  name: string;
  hidden: boolean;
  active: boolean;
  selected: string;
  dirtyPaths: ReadonlySet<string>;
  onPreview: (path: string) => void;
  onCreatedFile: (path: string) => void;
  onRenamed: (oldPath: string, newPath: string, isFolder: boolean) => void;
  onDeleted: (path: string, isFolder: boolean) => void;
  onGuardDirty: (targetPath: string, isFolder: boolean) => void;
}

const TREE_REFRESH_MS = 5000;

const matchesAnyDirty = (dirtyPaths: ReadonlySet<string>, targetPath: string, isFolder: boolean) =>
  [...dirtyPaths].some((openPath) => matchesPath(openPath, targetPath, isFolder));

function sameListing(a: DirectoryListing | undefined, b: DirectoryListing): boolean {
  return (
    !!a &&
    a.path === b.path &&
    a.entries.length === b.entries.length &&
    a.entries.every(
      (entry, i) => entry.path === b.entries[i].path && entry.isFolder === b.entries[i].isFolder,
    )
  );
}

function rememberListing(cache: Map<string, DirectoryListing>, listing: DirectoryListing) {
  if (cache.size >= 20) cache.delete(cache.keys().next().value!);
  cache.set(listing.path, listing);
}

export function Explorer({
  name,
  active,
  hidden,
  selected,
  dirtyPaths,
  onPreview,
  onCreatedFile,
  onRenamed,
  onDeleted,
  onGuardDirty,
}: ExplorerProps) {
  const [cache] = useState(() => new Map<string, DirectoryListing>());
  const root = useRef<HTMLElement>(null);
  const mountedRef = useMountedRef();
  const [dropTarget, setDropTarget] = useState("");
  const [directory, setDirectory] = useState<DirectoryListing>();
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [menuEntry, setMenuEntry] = useState<ExplorerEntry | null>(null);
  const menuAnchor = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [dialog, setDialog] = useState<ExplorerDialogState | null>(null);
  const [propertiesEntry, setPropertiesEntry] = useState<ExplorerEntry | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const loadGen = useRef(0);
  const pendingLoad = useRef<"none" | "nav" | "silent">("none");
  const path = directory?.path ?? "";
  const modalOpen = Boolean(dialog || propertiesEntry);
  const { placement, portalTarget } = useAnchoredMenu(Boolean(menuEntry), menuAnchor, {
    minWidth: 168,
  });

  useMenuDismiss(Boolean(menuEntry), placement, menuRef, menuAnchor, () => setMenuEntry(null));

  const invalidateSubtree = useCallback(
    (targetPath?: string) => {
      if (path) cache.delete(path);
      if (!targetPath) return;
      for (const key of cache.keys()) {
        if (matchesPath(key, targetPath, true)) cache.delete(key);
      }
    },
    [cache, path],
  );

  const navigate = useCallback(
    async (target: string): Promise<boolean> => {
      const id = ++loadGen.current;
      // Explicit navigation supersedes any pending silent refresh and owns error/path state.
      pendingLoad.current = "nav";
      const cached = cache.get(target);
      if (cached) setDirectory(cached);
      setAddress(target);
      setError("");
      setNotice("");
      setMenuEntry(null);
      try {
        const result = await folder(name, target);
        if (loadGen.current !== id) return false;
        rememberListing(cache, result);
        setDirectory(result);
        setAddress((current) => (current === target ? result.path : current));
        return true;
      } catch (failure) {
        if (loadGen.current === id) setError(String(failure));
        return false;
      } finally {
        if (loadGen.current === id) pendingLoad.current = "none";
      }
    },
    [name, cache],
  );

  const refreshSilent = useCallback(async () => {
    if (
      !path ||
      address !== path ||
      busy ||
      modalOpen ||
      menuEntry ||
      pendingLoad.current !== "none"
    ) {
      return;
    }
    const id = ++loadGen.current;
    pendingLoad.current = "silent";
    try {
      const result = await folder(name, path);
      if (loadGen.current !== id) return;
      rememberListing(cache, result);
      setDirectory((current) => (sameListing(current, result) ? current : result));
    } catch {
      // Background refreshes never overwrite user notices or surface transient errors.
    } finally {
      if (loadGen.current === id) pendingLoad.current = "none";
    }
  }, [name, path, address, busy, modalOpen, menuEntry, cache]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => void navigate(""));
    return () => cancelAnimationFrame(frame);
  }, [navigate]);

  useEffect(() => {
    if (!active || hidden || !path || address !== path || modalOpen) return;
    const timer = setInterval(() => void refreshSilent(), TREE_REFRESH_MS);
    const onFocus = () => void refreshSilent();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [active, hidden, path, address, modalOpen, refreshSilent]);

  const wasVisible = useRef(active && !hidden);
  useEffect(() => {
    const visible = active && !hidden;
    if (visible && !wasVisible.current && path && address === path) void refreshSilent();
    wasVisible.current = visible;
  }, [active, hidden, path, address, refreshSilent]);

  useEffect(() => {
    if (hidden || busy || !active) setMenuEntry(null);
  }, [hidden, busy, active]);

  const closeMenu = (restoreFocus = false) => {
    setMenuEntry(null);
    if (restoreFocus) menuAnchor.current?.focus({ preventScroll: true });
  };

  const openMenu = (entry: ExplorerEntry, trigger: HTMLButtonElement | null) => {
    if (busy || !trigger) return;
    menuAnchor.current = trigger;
    setMenuEntry((current) => (current?.path === entry.path ? null : entry));
  };

  const transfer = async (target: string, dropId?: string) => {
    if (!path || busy || address !== path) return;
    setBusy("Uploading…");
    setNotice("");
    setError("");
    try {
      const count = await upload(name, target, dropId);
      if (count) {
        cache.delete(target);
        if (target === path) await navigate(path);
        setNotice(`Uploaded ${count} ${count === 1 ? "file" : "files"} to ${target}.`);
      }
    } catch (failure) {
      cache.delete(target);
      await navigate(path);
      setError(String(failure));
    } finally {
      setBusy("");
    }
  };

  const handleDrop = useEffectEvent((point: { x: number; y: number } | null, id: string | null) => {
    const element =
      point && active && !hidden && !busy && !modalOpen && address === path
        ? document.elementFromPoint(point.x, point.y)
        : null;
    const target =
      element && root.current?.contains(element)
        ? (element.closest<HTMLElement>("[data-folder]")?.dataset.folder ?? path)
        : "";
    setDropTarget(id ? "" : target);
    if (target && id) void transfer(target, id);
  });

  useEffect(() => {
    const registered = onDesktopDrop((point, id) => {
      if (mountedRef.current) handleDrop(point, id);
    });
    void registered.catch((failure: unknown) => {
      if (mountedRef.current) setError(String(failure));
    });
    return () => {
      void registered.then((stop) => stop()).catch(() => {});
    };
  }, [mountedRef]);

  const save = async (target: string) => {
    setError("");
    setNotice("");
    setBusy("Downloading…");
    try {
      if (await download(name, target)) setNotice("Download complete.");
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy("");
    }
  };

  const openModal = (trigger: HTMLElement | null, open: () => void) => {
    setMenuEntry(null);
    returnFocus.current = trigger;
    open();
  };

  const restoreFocusAfterDialog = () => {
    const target = returnFocus.current;
    returnFocus.current = null;
    const focused = document.activeElement;
    if (focused && focused !== document.body && !focused.closest("dialog")) return;
    if (target?.isConnected) target.focus({ preventScroll: true });
    else root.current?.querySelector<HTMLButtonElement>(".desktop-actions button")?.focus();
  };

  const ready = !!directory && address === path;
  const canCreate = !busy && ready;

  return (
    <aside
      ref={root}
      className="desktop-explorer"
      hidden={hidden}
      aria-label="Explorer"
      data-drop={!!path && dropTarget === path}
    >
      <div className="desktop-tools">
        <h2>Explorer</h2>
        <button
          className="iconbtn"
          disabled={!path || path === "/"}
          aria-disabled={!!busy || undefined}
          aria-label="Parent folder"
          onClick={() => {
            if (!busy && path && path !== "/") {
              void navigate(path.slice(0, path.lastIndexOf("/")) || "/");
            }
          }}
        >
          <Icon name="back" />
        </button>
        <button
          className="iconbtn"
          aria-disabled={!!busy || !path || undefined}
          aria-label="Refresh folder"
          onClick={() => {
            if (!busy && path) void navigate(path);
          }}
        >
          <Icon name="refresh" />
        </button>
      </div>
      <form
        className="desktop-path"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void navigate(address);
        }}
      >
        <input
          aria-label="Sandbox folder"
          className="fieldcontrol"
          placeholder="Workspace"
          value={address}
          disabled={!!busy}
          onChange={(event) => setAddress(event.target.value)}
        />
        <button
          className="iconbtn"
          aria-label="Go to folder"
          aria-disabled={!!busy || undefined}
          onClick={(event) => {
            if (busy) event.preventDefault();
          }}
        >
          <Icon name="arrow" />
        </button>
      </form>
      <div className="desktop-actions" role="group" aria-label="Create in current folder">
        {(
          [
            ["create-file", "file-plus", "New file"],
            ["create-folder", "folder-plus", "New folder"],
          ] as const
        ).map(([kind, icon, label]) => (
          <button
            key={kind}
            type="button"
            className="btn small"
            disabled={!ready}
            aria-disabled={!!busy || undefined}
            onClick={(event) => {
              if (canCreate) {
                openModal(event.currentTarget, () => setDialog({ kind, parentPath: path }));
              }
            }}
          >
            <Icon name={icon} size={15} />
            {label}
          </button>
        ))}
      </div>
      <div className="desktop-files" aria-busy={!!busy}>
        {error && (
          <ErrorBanner title="Explorer error">
            <p>{error}</p>
          </ErrorBanner>
        )}
        {!directory && !error && (
          <span className="spinner desktop-delayed" role="status" aria-label="Reading folder" />
        )}
        {directory?.entries.length === 0 && <p className="desktop-empty">This folder is empty.</p>}
        {directory?.entries.map((entry) => (
          <div
            className="desktop-entry"
            key={entry.path}
            data-selected={entry.path === selected}
            data-folder={entry.isFolder ? entry.path : undefined}
            data-drop={entry.isFolder && dropTarget === entry.path}
            onContextMenu={(event) => {
              event.preventDefault();
              openMenu(
                entry,
                event.currentTarget.querySelector<HTMLButtonElement>(".desktop-entry-more"),
              );
            }}
          >
            <button
              className="desktop-file"
              title={entry.name}
              aria-disabled={!!busy || undefined}
              onClick={() => {
                if (busy) return;
                if (entry.isFolder) void navigate(entry.path);
                else onPreview(entry.path);
              }}
            >
              <Icon name={entry.isFolder ? "folder" : "template"} size={16} />
              <span>{entry.name}</span>
            </button>
            <button
              type="button"
              className="iconbtn desktop-entry-more"
              aria-disabled={!!busy || undefined}
              aria-label={`Actions for ${entry.name}`}
              aria-haspopup="menu"
              aria-expanded={menuEntry?.path === entry.path}
              title="Actions"
              onClick={(event) => openMenu(entry, event.currentTarget)}
            >
              <Icon name="more" size={16} />
            </button>
          </div>
        ))}
      </div>
      <div className="desktop-upload">
        <button
          className="btn small"
          disabled={!ready}
          aria-disabled={!!busy || undefined}
          onClick={() => {
            if (canCreate) void transfer(path);
          }}
        >
          <Icon name="plus" size={16} /> Upload files
        </button>
        <span role="status">
          {dropTarget
            ? `Drop into ${dropTarget}`
            : busy ||
              (address !== path
                ? "Open the folder before uploading"
                : notice || "Or drop files into this folder")}
        </span>
      </div>
      {menuEntry &&
        portalTarget &&
        placement &&
        createPortal(
          <div
            ref={menuRef}
            className="select-list select-list-fixed desktop-entry-menu"
            style={placement}
            role="menu"
            aria-label={`Actions for ${menuEntry.name}`}
            onKeyDown={(event) => handleMenuKeyDown(event, () => closeMenu(true))}
          >
            <button
              type="button"
              role="menuitem"
              className="select-option"
              onClick={() => {
                const entry = menuEntry;
                if (matchesAnyDirty(dirtyPaths, entry.path, entry.isFolder)) {
                  closeMenu(true);
                  onGuardDirty(entry.path, entry.isFolder);
                  return;
                }
                openModal(menuAnchor.current, () => setDialog({ kind: "rename", entry }));
              }}
            >
              <Icon name="edit" size={15} />
              Rename
            </button>
            {!menuEntry.isFolder && (
              <button
                type="button"
                role="menuitem"
                className="select-option"
                onClick={() => {
                  const target = menuEntry.path;
                  closeMenu(true);
                  void save(target);
                }}
              >
                <Icon name="download" size={15} />
                Download
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              className="select-option"
              onClick={() =>
                openModal(menuAnchor.current, () => setPropertiesEntry(menuEntry))
              }
            >
              <Icon name="info" size={15} />
              Properties
            </button>
            <button
              type="button"
              role="menuitem"
              className="select-option desktop-menu-danger"
              onClick={() => {
                const entry = menuEntry;
                openModal(menuAnchor.current, () =>
                  setDialog({
                    kind: "delete",
                    entry,
                    hasUnsavedEdits: matchesAnyDirty(dirtyPaths, entry.path, entry.isFolder),
                  }),
                );
              }}
            >
              <Icon name="trash" size={15} />
              Delete
            </button>
          </div>,
          portalTarget,
        )}
      {dialog && (
        <ExplorerDialog
          key={`${dialog.kind}-${dialog.kind === "rename" || dialog.kind === "delete" ? dialog.entry.path : dialog.parentPath}`}
          sandbox={name}
          state={dialog}
          onClose={() => {
            setDialog((current) => (current === dialog ? null : current));
            restoreFocusAfterDialog();
          }}
          onComplete={(result) => {
            const staleTarget =
              result.kind === "rename" || result.kind === "delete" ? result.entry.path : undefined;
            const message =
              result.kind === "create-file"
                ? `Created ${result.name}.`
                : result.kind === "create-folder"
                  ? `Created folder ${result.name}.`
                  : result.kind === "rename"
                    ? `Renamed to ${result.newName}.`
                    : `Deleted ${result.entry.name}.`;
            invalidateSubtree(staleTarget);
            void navigate(path).then((applied) => {
              if (applied) setNotice(message);
            });
            if (result.kind === "create-file") onCreatedFile(result.path);
            else if (result.kind === "rename") {
              onRenamed(result.entry.path, result.newPath, result.entry.isFolder);
            } else if (result.kind === "delete") {
              onDeleted(result.entry.path, result.entry.isFolder);
            }
          }}
        />
      )}
      {propertiesEntry && (
        <PropertiesDialog
          key={propertiesEntry.path}
          sandbox={name}
          entry={propertiesEntry}
          onClose={() => {
            setPropertiesEntry((current) => (current === propertiesEntry ? null : current));
            restoreFocusAfterDialog();
          }}
        />
      )}
    </aside>
  );
}
