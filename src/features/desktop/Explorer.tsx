import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ErrorBanner } from "../../common/components/ErrorBanner";
import Icon from "../../common/components/Icon";
import { useAnchoredMenu } from "../../common/components/useAnchoredMenu";
import { onDesktopDrop } from "../../common/platform";
import { download, folder, upload } from "../../domain/desktop";
import {
  ExplorerDialog,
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

function matchesAnyDirty(dirtyPaths: ReadonlySet<string>, targetPath: string, isFolder: boolean) {
  for (const openPath of dirtyPaths) {
    if (openPath === targetPath || (isFolder && openPath.startsWith(`${targetPath}/`))) {
      return true;
    }
  }
  return false;
}

function sameListing(a: DirectoryListing | undefined, b: DirectoryListing): boolean {
  if (!a || a.path !== b.path || a.entries.length !== b.entries.length) return false;
  for (let i = 0; i < a.entries.length; i += 1) {
    if (
      a.entries[i].path !== b.entries[i].path ||
      a.entries[i].isFolder !== b.entries[i].isFolder
    ) {
      return false;
    }
  }
  return true;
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
  const dialogRef = useRef<ExplorerDialogState | null>(null);
  const propertiesRef = useRef<ExplorerEntry | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const navigation = useRef(0);
  const silentRead = useRef(0);
  const navigationPending = useRef(false);
  const silentPending = useRef(false);
  const path = directory?.path ?? "";
  const { placement, portalTarget } = useAnchoredMenu(Boolean(menuEntry), menuAnchor, {
    minWidth: 168,
  });

  useEffect(() => {
    dialogRef.current = dialog;
  }, [dialog]);

  useEffect(() => {
    propertiesRef.current = propertiesEntry;
  }, [propertiesEntry]);

  const invalidateSubtree = useCallback(
    (targetPath?: string) => {
      if (path) cache.delete(path);
      if (!targetPath) return;
      cache.delete(targetPath);
      const prefix = `${targetPath}/`;
      for (const key of cache.keys()) {
        if (key.startsWith(prefix)) cache.delete(key);
      }
    },
    [cache, path],
  );

  const navigate = useCallback(
    async (target: string): Promise<boolean> => {
      const id = ++navigation.current;
      // Explicit navigation owns the error and displayed path; a background read that started earlier must not apply after it.
      silentRead.current += 1;
      silentPending.current = false;
      navigationPending.current = true;
      const cached = cache.get(target);
      if (cached) setDirectory(cached);
      setAddress(target);
      setError("");
      setNotice("");
      setMenuEntry(null);
      try {
        const result = await folder(name, target);
        if (navigation.current !== id) return false;
        if (cache.size >= 20) cache.delete(cache.keys().next().value!);
        cache.set(result.path, result);
        setDirectory(result);
        setAddress((current) => (current === target ? result.path : current));
        return true;
      } catch (failure) {
        if (navigation.current === id) setError(String(failure));
        return false;
      } finally {
        if (navigation.current === id) navigationPending.current = false;
      }
    },
    [name, cache],
  );

  const refreshSilent = useCallback(async () => {
    if (
      !path ||
      address !== path ||
      busy ||
      dialogRef.current ||
      propertiesRef.current ||
      menuEntry ||
      navigationPending.current ||
      silentPending.current
    ) {
      return;
    }
    const id = ++silentRead.current;
    silentPending.current = true;
    try {
      const result = await folder(name, path);
      if (silentRead.current !== id) return;
      if (cache.size >= 20) cache.delete(cache.keys().next().value!);
      cache.set(result.path, result);
      setDirectory((current) => (sameListing(current, result) ? current : result));
    } catch {
      // Background refreshes never overwrite user notices or surface transient errors.
    } finally {
      if (silentRead.current === id) silentPending.current = false;
    }
  }, [name, path, address, busy, menuEntry, cache]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => void navigate(""));
    return () => cancelAnimationFrame(frame);
  }, [navigate]);

  useEffect(() => {
    if (!active || hidden || !path || address !== path) return;
    const timer = setInterval(() => {
      void refreshSilent();
    }, TREE_REFRESH_MS);
    const onFocus = () => void refreshSilent();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [active, hidden, path, address, refreshSilent]);

  const wasVisible = useRef(active && !hidden);
  useEffect(() => {
    const visible = active && !hidden;
    if (visible && !wasVisible.current && path && address === path) {
      void refreshSilent();
    }
    wasVisible.current = visible;
  }, [active, hidden, path, address, refreshSilent]);

  useEffect(() => {
    if (!menuEntry || !placement) return;
    const dismiss = (event: Event) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !menuAnchor.current?.contains(target)) {
        setMenuEntry(null);
      }
    };
    if (!menuRef.current?.contains(document.activeElement)) {
      menuRef.current?.querySelector("button")?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [menuEntry, placement]);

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
      point && active && !hidden && !busy && !dialog && !propertiesEntry && address === path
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
    let mounted = true;
    const registered = onDesktopDrop((point, id) => {
      if (mounted) handleDrop(point, id);
    });
    void registered.catch((failure: unknown) => {
      if (mounted) setError(String(failure));
    });
    return () => {
      mounted = false;
      void registered.then((stop) => stop()).catch(() => {});
    };
  }, []);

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

  const startDialog = (next: ExplorerDialogState, trigger: HTMLElement | null) => {
    setMenuEntry(null);
    returnFocus.current = trigger;
    dialogRef.current = next;
    setDialog(next);
  };

  const startProperties = (entry: ExplorerEntry, trigger: HTMLElement | null) => {
    setMenuEntry(null);
    returnFocus.current = trigger;
    propertiesRef.current = entry;
    setPropertiesEntry(entry);
  };

  const restoreFocusAfterDialog = () => {
    const target = returnFocus.current;
    returnFocus.current = null;
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("dialog")) return;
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
            if (busy || !path || path === "/") return;
            void navigate(path.slice(0, path.lastIndexOf("/")) || "/");
          }}
        >
          <Icon name="back" />
        </button>
        <button
          className="iconbtn"
          aria-disabled={!!busy || !path || undefined}
          aria-label="Refresh folder"
          onClick={() => {
            if (busy || !path) return;
            void navigate(path);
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
        <button
          type="button"
          className="btn small"
          disabled={!ready}
          aria-disabled={!!busy || undefined}
          onClick={(event) => {
            if (!canCreate) return;
            startDialog({ kind: "create-file", parentPath: path }, event.currentTarget);
          }}
        >
          <Icon name="file-plus" size={15} />
          New file
        </button>
        <button
          type="button"
          className="btn small"
          disabled={!ready}
          aria-disabled={!!busy || undefined}
          onClick={(event) => {
            if (!canCreate) return;
            startDialog({ kind: "create-folder", parentPath: path }, event.currentTarget);
          }}
        >
          <Icon name="folder-plus" size={15} />
          New folder
        </button>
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
            if (!canCreate) return;
            void transfer(path);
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
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                closeMenu(true);
                return;
              }
              if (
                event.key === "ArrowUp" ||
                event.key === "ArrowDown" ||
                event.key === "Home" ||
                event.key === "End"
              ) {
                event.preventDefault();
                const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
                if (!items.length) return;
                if (event.key === "Home") {
                  items[0].focus();
                  return;
                }
                if (event.key === "End") {
                  items[items.length - 1].focus();
                  return;
                }
                const index = items.indexOf(document.activeElement as HTMLButtonElement);
                items[
                  (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length
                ]?.focus();
              }
            }}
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
                startDialog({ kind: "rename", entry }, menuAnchor.current);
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
              onClick={() => {
                startProperties(menuEntry, menuAnchor.current);
              }}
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
                startDialog(
                  {
                    kind: "delete",
                    entry,
                    hasUnsavedEdits: matchesAnyDirty(dirtyPaths, entry.path, entry.isFolder),
                  },
                  menuAnchor.current,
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
            if (dialogRef.current !== dialog) return;
            dialogRef.current = null;
            setDialog(null);
            restoreFocusAfterDialog();
          }}
          onComplete={(result) => {
            if (result.kind === "create-file") {
              invalidateSubtree();
              void navigate(path).then((applied) => {
                if (applied) setNotice(`Created ${result.name}.`);
              });
              onCreatedFile(result.path);
            } else if (result.kind === "create-folder") {
              invalidateSubtree();
              void navigate(path).then((applied) => {
                if (applied) setNotice(`Created folder ${result.name}.`);
              });
            } else if (result.kind === "rename") {
              invalidateSubtree(result.entry.path);
              void navigate(path).then((applied) => {
                if (applied) setNotice(`Renamed to ${result.newName}.`);
              });
              onRenamed(result.entry.path, result.newPath, result.entry.isFolder);
            } else {
              invalidateSubtree(result.entry.path);
              void navigate(path).then((applied) => {
                if (applied) setNotice(`Deleted ${result.entry.name}.`);
              });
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
            if (propertiesRef.current !== propertiesEntry) return;
            propertiesRef.current = null;
            setPropertiesEntry(null);
            restoreFocusAfterDialog();
          }}
        />
      )}
    </aside>
  );
}
