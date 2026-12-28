import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { ErrorBanner } from "../../common/components/ErrorBanner";
import Icon from "../../common/components/Icon";
import { onDesktopDrop } from "../../common/platform";
import { download, folder, upload } from "../../domain/desktop";

interface ExplorerProps {
  name: string;
  hidden: boolean;
  active: boolean;
  selected: string;
  onPreview: (path: string) => void;
}

export function Explorer({ name, active, hidden, selected, onPreview }: ExplorerProps) {
  const [cache] = useState(() => new Map<string, Awaited<ReturnType<typeof folder>>>());
  const root = useRef<HTMLElement>(null);
  const [dropTarget, setDropTarget] = useState("");
  const [directory, setDirectory] = useState<Awaited<ReturnType<typeof folder>>>();
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const request = useRef(0);
  const path = directory?.path ?? "";

  const navigate = useCallback(
    async (target: string) => {
      const id = ++request.current;
      const cached = cache.get(target);
      if (cached) setDirectory(cached);
      setAddress(target);
      setError("");
      setNotice("");
      try {
        const result = await folder(name, target);
        if (request.current !== id) return;
        if (cache.size >= 20) cache.delete(cache.keys().next().value!);
        cache.set(result.path, result);
        setDirectory(result);
        setAddress((current) => (current === target ? result.path : current));
      } catch (failure) {
        if (request.current === id) setError(String(failure));
      }
    },
    [name, cache],
  );

  useEffect(() => {
    const frame = requestAnimationFrame(() => void navigate(""));
    return () => cancelAnimationFrame(frame);
  }, [navigate]);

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
      await navigate(path);
      setError(String(failure));
    } finally {
      setBusy("");
    }
  };
  const handleDrop = useEffectEvent((point: { x: number; y: number } | null, id: string | null) => {
    const element =
      point && active && !hidden && !busy && address === path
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
    let active = true;
    const registered = onDesktopDrop((point, id) => {
      if (active) handleDrop(point, id);
    });
    void registered.catch((failure: unknown) => {
      if (active) setError(String(failure));
    });
    return () => {
      active = false;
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

  return (
    <aside
      ref={root}
      className="desktop-explorer"
      hidden={hidden}
      aria-label="Explorer"
      data-drop={!!path && dropTarget === path}
    >
      <div className="desktop-tools">
        <h3>Explorer</h3>
        <button
          className="iconbtn"
          disabled={!!busy || !path || path === "/"}
          aria-label="Parent folder"
          onClick={() => void navigate(path.slice(0, path.lastIndexOf("/")) || "/")}
        >
          <Icon name="back" />
        </button>
        <button
          className="iconbtn"
          disabled={!!busy}
          aria-label="Refresh folder"
          onClick={() => void navigate(path)}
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
          placeholder="Home"
          value={address}
          disabled={!!busy}
          onChange={(event) => setAddress(event.target.value)}
        />
        <button className="iconbtn" aria-label="Go to folder" disabled={!!busy}>
          <Icon name="arrow" />
        </button>
      </form>
      <div className="desktop-files" aria-busy={!!busy}>
        {error && (
          <ErrorBanner title="Explorer error">
            <p>{error}</p>
          </ErrorBanner>
        )}
        {!directory && !error && (
          <span className="spinner desktop-delayed" role="status" aria-label="Reading folder" />
        )}
        {!busy && directory?.entries.length === 0 && <p>This folder is empty.</p>}
        {directory?.entries.map((entry) => (
          <div
            className="desktop-entry"
            key={entry.path}
            data-selected={entry.path === selected}
            data-folder={entry.isFolder ? entry.path : undefined}
            data-drop={entry.isFolder && dropTarget === entry.path}
          >
            <button
              className="desktop-file"
              title={entry.name}
              disabled={!!busy}
              onClick={() => (entry.isFolder ? void navigate(entry.path) : onPreview(entry.path))}
            >
              <Icon name={entry.isFolder ? "folder" : "template"} size={16} />
              <span>{entry.name}</span>
            </button>
            {!entry.isFolder && (
              <button
                className="iconbtn"
                disabled={!!busy}
                aria-label={`Download ${entry.name}`}
                title="Download"
                onClick={() => void save(entry.path)}
              >
                <Icon name="download" size={16} />
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="desktop-upload">
        <button
          className="btn small"
          disabled={!!busy || !directory || address !== path}
          onClick={() => void transfer(path)}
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
    </aside>
  );
}
