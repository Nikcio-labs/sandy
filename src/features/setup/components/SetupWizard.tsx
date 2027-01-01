import { useEffect, useRef, useState } from "react";
import { EmptyIcon } from "../../../common/components/EmptyState";
import { Panel } from "../../../common/components/Panel";
import { Steps } from "../../../common/components/Steps";
import { Button } from "../../../common/components/Button";
import { Spinner } from "../../../common/components/Progress";
import type { SetupStatus } from "../../../domain/sandbox";
import { setupSsh } from "../../../domain/sandbox";
import Icon from "../../../common/components/Icon";
import { SETUP_STEPS } from "../setupSteps";
import type { SetupStep } from "../setupSteps";
import "./SetupWizard.css";

interface Props {
  status: SetupStatus | null;
  onCheckSetup: () => Promise<SetupStatus | null>;
  onDone: () => void;
}

export default function SetupWizard({ status, onCheckSetup, onDone }: Props) {
  const [current, setCurrent] = useState(() =>
    Math.max(
      0,
      SETUP_STEPS.findIndex((step) => !step.isDone(status)),
    ),
  );
  const [states, setStates] = useState<Record<string, "running" | "done" | "error" | "opened">>({});
  const [errorOutput, setErrorOutput] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [checking, setChecking] = useState(false);
  /** The automatic post-login SSH setup, and its quiet outcome. */
  const [sshBusy, setSshBusy] = useState(false);
  const [sshFailed, setSshFailed] = useState(false);
  const step = SETUP_STEPS[current];
  const busy = Object.values(states).includes("running");
  const isDone = (item: SetupStep) => item.isDone(status) || states[item.id] === "done";
  const allDone = SETUP_STEPS.every(isDone);
  const done = isDone(step);
  const failed = states[step.id] === "error" || errorOutput !== null;
  // The install step hands off to a terminal and returns immediately, so its button never reports busy; the check decides when it flips done.
  const runsInTerminal = step.id === "install";
  const terminalOpened = states[step.id] === "opened";
  const needsCli = current > 0 && !isDone(SETUP_STEPS[0]);
  const loginStep = SETUP_STEPS.find((item) => item.id === "login")!;
  const loginDone = isDone(loginStep);

  // SSH needs authentication but no user input. A failure must not block setup.
  const sshAttempted = useRef(false);
  useEffect(() => {
    if (!loginDone || sshAttempted.current) return;
    sshAttempted.current = true;
    setSshBusy(true);
    setupSsh()
      .then(() => setSshFailed(false))
      .catch(() => setSshFailed(true))
      .finally(() => setSshBusy(false));
  }, [loginDone]);

  const run = async () => {
    if (busy || checking) return;
    setErrorOutput(null);
    if (runsInTerminal) {
      // The install runs in a visible terminal: sudo and winget prompts need a real console the user can answer, so Sandy cannot capture it. The check decides when the step flips done.
      try {
        await step.run();
        setStates((previous) => ({ ...previous, [step.id]: "opened" }));
      } catch (error) {
        setErrorOutput(String(error));
      }
      return;
    }
    setStates((previous) => ({ ...previous, [step.id]: "running" }));
    try {
      await step.run();
      await onCheckSetup();
      setStates((previous) => ({ ...previous, [step.id]: "done" }));
    } catch (error) {
      setStates((previous) => ({ ...previous, [step.id]: "error" }));
      setErrorOutput(String(error));
    }
  };

  /** Re-run the setup check after a terminal-driven step may have finished. */
  const checkNow = async () => {
    if (checking || busy) return;
    setChecking(true);
    setErrorOutput(null);
    try {
      const next = await onCheckSetup();
      if (next && step.isDone(next)) {
        setStates((previous) => ({ ...previous, [step.id]: "done" }));
      }
    } catch (error) {
      setErrorOutput(String(error));
    } finally {
      setChecking(false);
    }
  };

  const jumpTo = (index: number) => {
    setCurrent(index);
    setFinished(false);
    setErrorOutput(null);
  };

  const next = () => {
    if (current === SETUP_STEPS.length - 1) setFinished(true);
    else jumpTo(current + 1);
  };

  return (
    <section className="setup-flow" aria-labelledby="setup-title">
      <h2 id="setup-title">Setup</h2>
      <Steps
        aria-label="Setup steps"
        items={SETUP_STEPS.map((item, index) => ({
          label: item.label,
          accessibleLabel: `Step ${index + 1}: ${item.label}`,
          complete: isDone(item),
        }))}
        current={finished ? null : current}
        disabled={busy || checking}
        onSelect={jumpTo}
      />
      {finished ? (
        <Panel className="setup-finish">
          <EmptyIcon tone={allDone ? "green" : "brand"}>
            <Icon name={allDone ? "check" : "shield"} size={34} />
          </EmptyIcon>
          <h3>
            {allDone
              ? "You’re all set"
              : `${SETUP_STEPS.filter((item) => !isDone(item)).length} step${
                  SETUP_STEPS.filter((item) => !isDone(item)).length === 1 ? "" : "s"
                } left for later`}
          </h3>
          <p>
            {allDone
              ? "Your sandbox tools are configured and ready to use."
              : "You can use Sandy now; the remaining steps can wait."}
          </p>
          <div className="actionbar">
            <Button variant="primary" onClick={onDone}>
              Start using Sandy <Icon name="arrow" size={18} />
            </Button>
          </div>
        </Panel>
      ) : (
        <Panel className="step-card" aria-busy={busy || checking}>
          <h3>{step.title}</h3>
          <p className="step-description">{step.description}</p>
          {!done && step.guide && (
            <ul className="step-guide">
              {step.guide.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          <div className="step-feedback" aria-live="polite">
            {failed ? (
              <p className="step-note failure">Something didn’t go through. You can try again.</p>
            ) : done ? (
              <p className="step-note success">
                <Icon name="check" size={18} />
                {states[step.id] === "done" || runsInTerminal
                  ? "Done — you’re good to go."
                  : "Already set up on this computer. One less thing to do!"}
              </p>
            ) : needsCli ? (
              <p className="step-note">Install the CLI in step 1 before running this step.</p>
            ) : null}
          </div>
          {/* The automatic SSH setup runs right after sign-in; its result is
              worth a line, but never a step of its own. */}
          {current === SETUP_STEPS.indexOf(loginStep) && (
            <p className="step-note" role="status">
              {sshBusy ? (
                <>
                  <Spinner /> Setting up SSH access…
                </>
              ) : sshFailed ? (
                <>
                  <Icon name="info" size={16} /> SSH setup couldn’t finish. You can run
                  <code> sbx setup ssh</code> later.
                </>
              ) : isDone(loginStep) && status?.sshSetUp ? (
                <>
                  <Icon name="check" size={16} /> SSH access is set up.
                </>
              ) : null}
            </p>
          )}
          {errorOutput && (
            <details className="step-output failure" open>
              <summary>View error details</summary>
              <pre tabIndex={0}>{errorOutput}</pre>
            </details>
          )}
          <div className="actionbar">
            {current > 0 && (
              <Button
                disabled={busy || checking}
                onClick={() => {
                  setCurrent((value) => value - 1);
                  setErrorOutput(null);
                }}
              >
                Back
              </Button>
            )}
            {runsInTerminal && !done ? (
              <>
                <Button
                  variant={terminalOpened ? "standard" : "primary"}
                  onClick={() => void run()}
                >
                  {terminalOpened ? "Reopen install" : step.action}
                  <Icon name="terminal" size={16} />
                </Button>
                <Button
                  variant={terminalOpened ? "primary" : "standard"}
                  disabled={checking}
                  onClick={() => void checkNow()}
                >
                  {checking ? <Spinner /> : <Icon name="refresh" size={16} />}
                  {checking ? "Checking…" : "Check install"}
                </Button>
              </>
            ) : done && !failed ? (
              <>
                <Button variant="primary" disabled={busy || checking} onClick={next}>
                  {current === SETUP_STEPS.length - 1 ? "Finish setup" : "Continue"}
                  <Icon name="arrow" size={17} />
                </Button>
                {!runsInTerminal && (
                  <Button
                    variant="text"
                    disabled={busy || checking}
                    onClick={() => void run()}
                  >
                    Run again
                  </Button>
                )}
              </>
            ) : (
              <>
                <Button
                  variant="primary"
                  disabled={busy || checking || needsCli}
                  onClick={() => void run()}
                >
                  {busy ? <Spinner /> : null}
                  {failed ? "Try again" : step.action}
                  {!busy && <Icon name="arrow" size={17} />}
                </Button>
                <Button variant="text" disabled={busy || checking} onClick={next}>
                  Decide later
                </Button>
              </>
            )}
          </div>
        </Panel>
      )}
      {!finished && (
        <div className="setup-footer">
          <Button variant="text" disabled={busy || checking} onClick={onDone}>
            Set up later
          </Button>
        </div>
      )}
    </section>
  );
}
