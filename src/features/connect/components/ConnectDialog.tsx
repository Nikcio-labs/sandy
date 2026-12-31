import { useCallback, useEffect, useRef, useState } from "react";
import type { ConnectionInfo, SandboxInfo } from "../../../domain/sandbox";
import { connectionInfo } from "../../../domain/sandbox";
import { stateKind } from "../../../common/lib/sandboxState";
import Icon from "../../../common/components/Icon";
import { copyText } from "../../../common/lib/clipboard";
import { ServerInfo } from "./ServerInfo";
import type { Feedback } from "./ServerInfo";
import "./ConnectDialog.css";

export interface ConnectDialogProps {
  sandbox: SandboxInfo;
  onClose: () => void;
}

export default function ConnectDialog({ sandbox, onClose }: ConnectDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const infoRequest = useRef(0);
  const [info, setInfo] = useState<ConnectionInfo | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const running = stateKind(sandbox.state) === "running";

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  const loadInfo = useCallback(async () => {
    const request = ++infoRequest.current;
    setLoadingInfo(true);
    setInfoError(null);
    try {
      const next = await connectionInfo(sandbox.name);
      if (request === infoRequest.current) setInfo(next);
    } catch (failure) {
      if (request === infoRequest.current) setInfoError(String(failure));
    } finally {
      if (request === infoRequest.current) setLoadingInfo(false);
    }
  }, [sandbox.name]);

  useEffect(() => {
    void loadInfo();
    return () => {
      infoRequest.current += 1;
    };
  }, [loadInfo]);

  const close = () => dialog.current?.close();

  const copy = async (text: string, label: string) => {
    try {
      await copyText(text);
      setFeedback({ kind: "success", text: `${label} copied.` });
    } catch (failure) {
      setFeedback({ kind: "error", text: `Couldn’t copy: ${String(failure)}` });
    }
  };

  return (
    <dialog
      ref={dialog}
      className="appdialog connect-dialog"
      aria-labelledby="connect-title"
      onClose={(event) => {
        // StrictMode can reopen the dialog before an earlier close event arrives.
        if (!event.currentTarget.open) onClose();
      }}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom
        )
          close();
      }}
    >
      <button className="iconbtn dialogclose" aria-label="Close connection dialog" onClick={close}>
        <Icon name="close" />
      </button>
      <div className="connect-body">
        <h2 id="connect-title">Connect to {sandbox.name} with OpenCode Desktop</h2>

        {!running && (
          <p className="banner">
            This sandbox is not running. Close this dialog and use <strong>Start</strong> in its
            details before connecting.
          </p>
        )}

        <ol className="connection-steps">
          <li>
            Open <strong>OpenCode Desktop</strong> on your computer.
          </li>
          <li>
            Go to <strong>Settings → Server → Add SSH Server</strong>.
          </li>
          <li>
            Enter <code>{info?.host ?? `${sandbox.name}.sbx`}</code>.
          </li>
          <li>Save the server and select it to connect to the sandbox.</li>
        </ol>

        <details className="ssh-info" open>
          <summary>SSH connection details</summary>
          <ServerInfo
            info={info}
            loading={loadingInfo}
            error={infoError}
            onReload={() => void loadInfo()}
            onCopy={(text, label) => void copy(text, label)}
          />
        </details>

        <div className="connection-feedback" aria-live="polite" aria-atomic="true">
          {feedback && (
            <p className={feedback.kind} role={feedback.kind === "error" ? "alert" : "status"}>
              <Icon name={feedback.kind === "success" ? "check" : "help"} size={19} />
              {feedback.text}
            </p>
          )}
        </div>
      </div>

      <div className="dialogfoot">
        <button type="button" className="btn primary" onClick={close}>
          Done
        </button>
      </div>
    </dialog>
  );
}
