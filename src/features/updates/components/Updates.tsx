import { useEffect, useId, useRef, useState } from "react";
import { ActionBar, SectionHeader, StatusLine } from "../../../common/components/ActionBar";
import { Button } from "../../../common/components/Button";
import { Spinner, Progress } from "../../../common/components/Progress";
import { useAppVersion } from "../../../common/hooks/useAppVersion";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import Icon from "../../../common/components/Icon";
import { useUpdater } from "../hooks/useUpdater";
import { ChangelogDialog } from "./ChangelogDialog";

let checkedThisSession = false;

/** Settings → Updates: checks GitHub Releases, downloads with progress, and restarts. */
export default function Updates() {
  const id = useId();
  const { state, error, busy, check, dismiss } = useUpdater();
  const version = useAppVersion();
  const [changelogOpen, setChangelogOpen] = useState(false);

  const checkedOnMount = useRef(false);
  useEffect(() => {
    if (checkedOnMount.current || checkedThisSession) return;
    checkedOnMount.current = true;
    checkedThisSession = true;
    check();
  }, [check]);

  const progress =
    state.step === "downloading" && state.total !== null
      ? Math.min(100, Math.round((state.downloaded / state.total) * 100))
      : null;

  return (
    <section
      className="group group-body update-card mt-0 px-5 py-4"
      aria-labelledby={`${id}-title`}
      aria-busy={state.step === "checking"}
    >
      <SectionHeader className="justify-start gap-2.5">
        <div>
          <h2 id={`${id}-title`} className="m-0 text-[18px]">
            Updates
          </h2>
          {version && (
            <p className="help update-version m-0 block text-body-sm font-normal tabular-nums text-muted">
              You’re running Sandy {version}.
            </p>
          )}
        </div>
        {state.step === "idle" && !error && (
          <Button size="small" className="ml-auto" onClick={check} disabled={busy}>
            <Icon name="refresh" size={16} />
            Check for updates
          </Button>
        )}
      </SectionHeader>

      {error && (
        <ErrorBanner
          title={
            error.canRetry ? "Sandy could not check for updates." : "Updating is not available."
          }
          actionLabel={error.canRetry ? "Try again" : undefined}
          onAction={error.canRetry ? check : undefined}
          disabled={busy}
        >
          <p>{error.message}</p>
        </ErrorBanner>
      )}

      {state.step === "checking" && (
        <StatusLine>
          <Spinner /> Checking for updates…
        </StatusLine>
      )}

      {state.step === "available" && (
        <div className="update-offer">
          <p className="mb-1 mt-[14px] text-body-sm leading-[1.7] text-ink">
            <strong>Sandy {state.version}</strong> is available.
          </p>
          <ActionBar className="mt-3 gap-2">
            <Button variant="primary" onClick={() => void state.download()}>
              Download update
            </Button>
            {state.notes && <Button onClick={() => setChangelogOpen(true)}>See changes</Button>}
            <Button
              onClick={() => {
                setChangelogOpen(false);
                dismiss();
              }}
            >
              Not now
            </Button>
          </ActionBar>
        </div>
      )}

      {state.step === "available" && changelogOpen && state.notes && (
        <ChangelogDialog
          version={state.version}
          notes={state.notes}
          onClose={() => setChangelogOpen(false)}
        />
      )}

      {state.step === "downloading" && (
        <div className="update-progress mb-1 mt-[14px]">
          <p className="setup-progress-label mb-2 mt-0 whitespace-nowrap text-body-sm text-muted">
            {progress !== null ? `Downloading… ${progress}%` : "Downloading…"}
          </p>
          <Progress
            className="m-0"
            role="progressbar"
            aria-label="Update download progress"
            max={100}
            value={progress ?? 0}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress ?? 0}
          />
        </div>
      )}

      {state.step === "installing" && (
        <StatusLine>
          <Spinner /> Installing update…
        </StatusLine>
      )}

      {state.step === "ready" && (
        <div className="update-offer">
          <p className="mb-1 mt-[14px] text-body-sm leading-[1.7] text-ink">
            <strong>Sandy {state.version}</strong> is installed. Restart to start using it.
          </p>
          <ActionBar className="mt-3 gap-2">
            <Button variant="primary" onClick={() => void state.restart()}>
              Restart now
            </Button>
          </ActionBar>
        </div>
      )}
    </section>
  );
}
