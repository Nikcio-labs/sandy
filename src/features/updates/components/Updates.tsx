import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../../common/components/Button";
import { Spinner, Progress } from "../../../common/components/Progress";
import { useAppVersion } from "../../../common/hooks/useAppVersion";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import Icon from "../../../common/components/Icon";
import { useUpdater } from "../hooks/useUpdater";
import { ChangelogDialog } from "./ChangelogDialog";
import "./Updates.css";

// Settings mounts and unmounts this card on every navigation; the automatic check runs once per app session, like the startup setup check.
let checkedThisSession = false;

/** Settings → Updates: checks GitHub Releases for a newer Sandy, downloads it with a progress bar, and restarts into the new version. The updater plugin verifies the release signature before anything is installed. */
export default function Updates() {
  const id = useId();
  const { state, error, busy, check, dismiss } = useUpdater();
  const version = useAppVersion();
  const [changelogOpen, setChangelogOpen] = useState(false);

  // StrictMode mounts effects twice; the ref keeps the automatic check single-shot per component instance.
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
      className="group group-body update-card"
      aria-labelledby={`${id}-title`}
      aria-busy={state.step === "checking"}
    >
      <div className="sectionhead">
        <div>
          <h2 id={`${id}-title`}>Updates</h2>
          {version && (
            <p className="help update-version">You’re running Sandy {version}.</p>
          )}
        </div>
        {state.step === "idle" && !error && (
          <Button size="small" onClick={check} disabled={busy}>
            <Icon name="refresh" size={16} />
            Check for updates
          </Button>
        )}
      </div>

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
        <p className="statusline" role="status">
          <Spinner /> Checking for updates…
        </p>
      )}

      {state.step === "available" && (
        <div className="update-offer">
          <p>
            <strong>Sandy {state.version}</strong> is available.
          </p>
          <div className="actionbar">
            <Button variant="primary" onClick={() => void state.download()}>
              Download update
            </Button>
            {state.notes && (
              <Button onClick={() => setChangelogOpen(true)}>
                See changes
              </Button>
            )}
            <Button
              onClick={() => {
                // A stale open flag would pop the dialog over the next offer without a click, since the offer (and the dialog) unmount while the flag survives in this card.
                setChangelogOpen(false);
                dismiss();
              }}
            >
              Not now
            </Button>
          </div>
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
        <div className="update-progress">
          <p className="setup-progress-label">
            {progress !== null ? `Downloading… ${progress}%` : "Downloading…"}
          </p>
          <Progress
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
        <p className="statusline" role="status">
          <Spinner /> Installing update…
        </p>
      )}

      {state.step === "ready" && (
        <div className="update-offer">
          <p>
            <strong>Sandy {state.version}</strong> is installed. Restart to start using it.
          </p>
          <div className="actionbar">
            <Button variant="primary" onClick={() => void state.restart()}>
              Restart now
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
