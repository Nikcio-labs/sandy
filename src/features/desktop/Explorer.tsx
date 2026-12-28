import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { ErrorBanner } from "../../common/components/ErrorBanner";
import Icon from "../../common/components/Icon";
import { onDesktopDrop } from "../../common/platform";
import { download, folder, preview, upload } from "../../domain/desktop";

interface ExplorerProps {
  name: string;
  hidden: boolean;
  selected: string;
  onPreview: (path: string) => void;
}

export function Explorer({ name, hidden, selected, onPreview }: ExplorerProps) {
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
      setBusy("Reading folder…");
      setError("");
      setNotice("");
      try {
        const result = await folder(name, target);
        if (request.current !== id) return;
        setDirectory(result);
        setAddress(result.path);
      } catch (failure) {
        if (request.current === id) setError(String(failure));
      } finally {
        if (request.current === id) setBusy("");
      }
    },
    [name],
  );

  useEffect(() => {
    void navigate("");
  }, [navigate]);

  const transfer = async (dropId?: string) => {
    if (!path || busy || address !== path) return;
    setBusy("Uploading…");
    setNotice("");
    setError("");
    try {
      const count = await upload(name, path, dropId);
      if (count) {
        await navigate(path);
        setNotice(`Uploaded ${count} ${count === 1 ? "file" : "files"}.`);
      }
    } catch (failure) {
      await navigate(path);
      setError(String(failure));
    } finally {
      setBusy("");
    }
  };
  const handleDrop = useEffectEvent((id: string) => {
    if (!hidden) void transfer(id);
  });

  useEffect(() => {
    let active = true;
    const registered = onDesktopDrop((id) => {
      if (active) handleDrop(id);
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
    <aside className="desktop-explorer" hidden={hidden} aria-label="Explorer">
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
        {!busy && directory?.entries.length === 0 && <p>This folder is empty.</p>}
        {directory?.entries.map((entry) => (
          <div className="desktop-entry" key={entry.path} data-selected={entry.path === selected}>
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
          onClick={() => void transfer()}
        >
          <Icon name="plus" size={16} /> Upload files
        </button>
        <span role="status">
          {busy ||
            (address !== path
              ? "Open the folder before uploading"
              : notice || "Or drop files into this folder")}
        </span>
      </div>
    </aside>
  );
}

export function FilePreview({ name, path }: { name: string; path: string }) {
  const [content, setContent] = useState<Awaited<ReturnType<typeof preview>>>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void preview(name, path)
      .then((value) => {
        if (active) setContent(value);
      })
      .catch((failure: unknown) => {
        if (active) setError(String(failure));
      });
    return () => {
      active = false;
    };
  }, [name, path]);
  return (
    <section className="desktop-content" aria-label="File preview">
      <code>{path}</code>
      {error ? (
        <ErrorBanner title="Preview unavailable">
          <p>{error}</p>
        </ErrorBanner>
      ) : !content ? (
        <p role="status">Loading…</p>
      ) : content.text === null ? (
        <p>Binary file. Use Download in Explorer to save it.</p>
      ) : (
        <>
          {content.truncated && <p>Showing the first 128 KiB.</p>}
          <pre>{content.text || "Empty file"}</pre>
        </>
      )}
    </section>
  );
}
