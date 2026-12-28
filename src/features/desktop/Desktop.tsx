import { lazy, Suspense, useCallback, useRef, useState } from "react";
import Icon from "../../common/components/Icon";
import { Explorer } from "./Explorer";
import { FilePreview, type Content, type PreviewMode } from "./FilePreview";
import { Ports } from "./Ports";
import "./Desktop.css";

const Console = lazy(() => import("./Console"));
type Tab = "Terminal" | "Chat" | "Ports" | "Preview";

function matchesPath(openFile: string, targetPath: string, isFolder: boolean) {
  return (
    !!openFile &&
    (openFile === targetPath || (isFolder && openFile.startsWith(`${targetPath}/`)))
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
  const [tab, setTab] = useState<Tab>("Chat");
  const selectedTab = useRef<HTMLButtonElement>(null);
  const focusTab = useCallback(() => selectedTab.current?.focus(), []);
  const [terminalStarted, setTerminalStarted] = useState(false);
  const [portsStarted, setPortsStarted] = useState(false);
  const [showExplorer, setShowExplorer] = useState(true);
  const [file, setFile] = useState("");
  const [initialMode, setInitialMode] = useState<PreviewMode>("preview");
  const [cache] = useState(() => new Map<string, Content>());
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState(false);
  const tabs: Tab[] = ["Chat", "Terminal", "Ports"];
  if (file) tabs.push("Preview");

  const updateDirty = (value: boolean) => {
    setDirty(value);
    onDirty(value);
    if (!value) setMessage(false);
  };

  const leaveFile = (next: () => void) => {
    if (!dirty) return next();
    setTab("Preview");
    setMessage(true);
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
    if (matchesPath(file, oldPath, isFolder)) {
      setInitialMode("preview");
      setFile(file === oldPath ? newPath : `${newPath}${file.slice(oldPath.length)}`);
    }
  };

  const handleDeleted = (deletedPath: string, isFolder: boolean) => {
    const prefix = `${deletedPath}/`;
    for (const key of cache.keys()) {
      if (key === deletedPath || (isFolder && key.startsWith(prefix))) {
        cache.delete(key);
      }
    }
    if (matchesPath(file, deletedPath, isFolder)) {
      setFile("");
      updateDirty(false);
      if (tab === "Preview") setTab("Chat");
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
        <button className="btn small" onClick={() => leaveFile(onClose)}>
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
            selected={file}
            dirty={dirty}
            onPreview={(path) => {
              if (path === file) setTab("Preview");
              else
                leaveFile(() => {
                  setInitialMode("preview");
                  setFile(path);
                  setTab("Preview");
                });
            }}
            onCreatedFile={(path) => {
              if (!dirty) {
                setInitialMode("text");
                setFile(path);
                setTab("Preview");
              }
            }}
            onRenamed={handleRenamed}
            onDeleted={handleDeleted}
            onGuardDirty={() => {
              setTab("Preview");
              setMessage(true);
            }}
          />
        )}
        <section className="desktop-pane" aria-label="Workspace">
          <div className="desktop-tabs" role="group" aria-label="Desktop tabs">
            {tabs.map((item) => (
              <button
                key={item}
                ref={tab === item ? selectedTab : null}
                aria-pressed={tab === item}
                onClick={() => {
                  if (item === "Terminal") setTerminalStarted(true);
                  if (item === "Ports") setPortsStarted(true);
                  setTab(item);
                }}
              >
                {item}
                {item === "Preview" && dirty ? " •" : ""}
              </button>
            ))}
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
          {file && (
            <FilePreview
              key={file}
              name={name}
              path={file}
              cache={cache}
              hidden={tab !== "Preview"}
              running={running}
              message={message}
              initialMode={initialMode}
              onDirty={updateDirty}
            />
          )}
        </section>
      </div>
    </>
  );
}
