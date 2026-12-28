import { lazy, Suspense, useState } from "react";
import Icon from "../../common/components/Icon";
import { WindowControls } from "../../common/components/WindowControls";
import { stateKind } from "../../common/lib/sandboxState";
import type { SandboxInfo } from "../../domain/sandbox";
import { Explorer, FilePreview } from "./Explorer";
import { Ports } from "./Ports";
import "./Desktop.css";

const Console = lazy(() => import("./Console"));
type Tab = "Terminal" | "Chat" | "Ports" | "Preview";

export function Desktop({ sandbox, onClose }: { sandbox: SandboxInfo; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("Terminal");
  const [chatStarted, setChatStarted] = useState(false);
  const [showExplorer, setShowExplorer] = useState(true);
  const [file, setFile] = useState("");
  const { name, agent } = sandbox;
  const running = stateKind(sandbox.state) === "running";
  const tabs: Tab[] = ["Terminal", "Chat", "Ports"];
  if (file) tabs.push("Preview");

  return (
    <>
      <header className="desktop-head" data-tauri-drag-region="deep">
        <button
          className="iconbtn"
          aria-label="Toggle explorer"
          aria-pressed={showExplorer}
          onClick={() => setShowExplorer(!showExplorer)}
        >
          <Icon name="folder" />
        </button>
        <h2 id="desktop-title" title={name}>
          Sandy Desktop · {name}
        </h2>
        <button className="btn small" onClick={onClose}>
          Disconnect
        </button>
        <WindowControls />
      </header>
      {!running ? (
        <p className="banner" role="alert">
          This sandbox isn’t running. Disconnect and start it on the dashboard.
        </p>
      ) : (
        <div className="desktop-workspace">
          <Explorer
            name={name}
            hidden={!showExplorer}
            selected={file}
            onPreview={(path) => {
              setFile(path);
              setTab("Preview");
            }}
          />
          <section className="desktop-pane" aria-label="Workspace">
            <div className="desktop-tabs" role="group" aria-label="Desktop tabs">
              {tabs.map((item) => (
                <button
                  key={item}
                  aria-pressed={tab === item}
                  onClick={() => {
                    if (item === "Chat") setChatStarted(true);
                    setTab(item);
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
            <Suspense fallback={<p role="status">Loading terminal…</p>}>
              <Console name={name} active={tab === "Terminal"} />
              {chatStarted &&
                (agent && agent !== "shell" ? (
                  <Console name={name} agent={agent} active={tab === "Chat"} />
                ) : (
                  <p hidden={tab !== "Chat"} className="banner">
                    This sandbox has no chat agent. Choose a sandbox with an agent to use Chat.
                  </p>
                ))}
            </Suspense>
            {tab === "Ports" && <Ports name={name} />}
            {tab === "Preview" && <FilePreview key={file} name={name} path={file} />}
          </section>
        </div>
      )}
    </>
  );
}
