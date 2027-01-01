import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../../common/components/Button";
import { Banner } from "../../../common/components/Banner";
import { Dialog, DialogClose, DialogTitle } from "../../../common/components/Dialog";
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
    <Dialog
      ref={dialog}
      className="connect-dialog"
      closeOnBackdrop
      aria-labelledby="connect-title"
      onClose={onClose}
    >
      <DialogClose floating label="Close connection dialog" iconSize={22} />
      <div className="connect-body">
        <DialogTitle id="connect-title">Connect to {sandbox.name} with OpenCode Desktop</DialogTitle>

        {!running && (
          <Banner>
            This sandbox is not running. Close this dialog and use <strong>Start</strong> in its
            details before connecting.
          </Banner>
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
        <Button variant="primary" onClick={close}>
          Done
        </Button>
      </div>
    </Dialog>
  );
}
