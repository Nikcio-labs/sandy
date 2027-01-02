import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "../../../common/lib/cn";
import { Button } from "../../../common/components/Button";
import { Banner } from "../../../common/components/Banner";
import { Dialog, DialogClose, DialogTitle } from "../../../common/components/Dialog";
import { Disclosure } from "../../../common/components/Disclosure";
import type { ConnectionInfo, SandboxInfo } from "../../../domain/sandbox";
import { connectionInfo } from "../../../domain/sandbox";
import { stateKind } from "../../../common/lib/sandboxState";
import Icon from "../../../common/components/Icon";
import { copyText } from "../../../common/lib/clipboard";
import { ServerInfo, type Feedback } from "./ServerInfo";

export interface ConnectDialogProps {
  sandbox: SandboxInfo;
  onClose: () => void;
}

export default function ConnectDialog({ sandbox, onClose }: ConnectDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const detailsSummary = useRef<HTMLElement>(null);
  const infoRequest = useRef(0);
  const [info, setInfo] = useState<ConnectionInfo | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [detailsOpen, setDetailsOpen] = useState(true);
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
      if (request === infoRequest.current) {
        setInfoError(String(failure));
        setDetailsOpen(true);
      }
    } finally {
      if (request === infoRequest.current) setLoadingInfo(false);
    }
  }, [sandbox.name]);

  const retryInfo = () => {
    // The retry button unmounts when the error clears, so focus the summary that stays mounted through loading and the result.
    detailsSummary.current?.focus();
    setDetailsOpen(true);
    void loadInfo();
  };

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
      className="connect-dialog flex h-fit w-[min(540px,calc(100vw-28px))] flex-col overflow-clip p-0"
      closeOnBackdrop
      aria-labelledby="connect-title"
      onClose={onClose}
    >
      <DialogClose floating label="Close connection dialog" iconSize={22} />
      <div className="connect-body min-h-0 flex-1 overflow-y-auto px-6 py-[22px] max-narrow:px-4 max-narrow:py-[18px] [&_code]:select-text [&_code]:text-body-sm [&_code]:[overflow-wrap:anywhere] [&_p]:text-body-sm [&_p]:leading-[1.6] [&_p]:text-muted">
        <DialogTitle id="connect-title" className="mb-2 mr-[30px] mt-0 [overflow-wrap:anywhere]">
          Connect to {sandbox.name} with OpenCode Desktop
        </DialogTitle>

        {!running && (
          <Banner>
            This sandbox is not running. Close this dialog and use <strong>Start</strong> in its
            details before connecting.
          </Banner>
        )}

        <ol className="connection-steps my-4 pl-[19px] text-body-sm leading-[1.7] text-muted [&_code]:rounded-sm [&_code]:bg-surface-sunken [&_code]:px-1.5 [&_code]:py-[1px] [&_code]:text-ink [&_li+li]:mt-2">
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

        <Disclosure
          className="ssh-info [&_summary]:text-body-sm [&_summary]:font-mid [&_summary]:text-brand-dark"
          summary="SSH connection details"
          summaryRef={detailsSummary}
          open={detailsOpen}
          onToggle={(event) => setDetailsOpen(event.currentTarget.open)}
        >
          <ServerInfo
            info={info}
            loading={loadingInfo}
            error={infoError}
            onReload={retryInfo}
            onCopy={(text, label) => void copy(text, label)}
          />
        </Disclosure>

        <div className="connection-feedback" aria-live="polite" aria-atomic="true">
          {feedback && (
            <p
              className={cn(
                "mb-0 mt-3 flex items-center gap-2",
                feedback.kind === "error" ? "error text-red" : "success text-green",
              )}
              role={feedback.kind === "error" ? "alert" : "status"}
            >
              <Icon name={feedback.kind === "success" ? "check" : "help"} size={19} />
              {feedback.text}
            </p>
          )}
        </div>
      </div>

      <div className="dialogfoot mt-0 flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-6 py-3">
        <Button variant="primary" onClick={close}>
          Done
        </Button>
      </div>
    </Dialog>
  );
}
