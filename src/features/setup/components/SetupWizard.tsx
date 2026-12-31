import { useEffect, useRef, useState } from "react";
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

/** Short window that absorbs the second click of a double-click after controls change under the pointer. */
const ACTIVATION_GUARD_MS = 400;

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

  // Refs reject duplicate activations synchronously, before React can swap the actionbar under a double-click.
  const transitionGuardUntil = useRef(0);
  const actionGuardUntil = useRef(0);
  const checkGuardUntil = useRef(0);
  const actionInFlight = useRef(false);
  const checkInFlight = useRef(false);
  const handoffRequested = useRef(false);
  const transitionLocked = () => Date.now() < transitionGuardUntil.current;
  const armTransitionGuard = () => {
    transitionGuardUntil.current = Date.now() + ACTIVATION_GUARD_MS;
  };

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
    if (
      busy ||
      checking ||
      actionInFlight.current ||
      checkInFlight.current ||
      transitionLocked() ||
      Date.now() < actionGuardUntil.current
    ) {
      return;
    }
    actionGuardUntil.current = Date.now() + ACTIVATION_GUARD_MS;
    actionInFlight.current = true;
    setErrorOutput(null);
    try {
      if (runsInTerminal) {
        // The install runs in a visible terminal: sudo and winget prompts need a real console the user can answer, so Sandy cannot capture it. The check decides when the step flips done.
        await step.run();
        setStates((previous) => ({ ...previous, [step.id]: "opened" }));
        return;
      }
      setStates((previous) => ({ ...previous, [step.id]: "running" }));
      await step.run();
      await onCheckSetup();
      setStates((previous) => ({ ...previous, [step.id]: "done" }));
    } catch (error) {
      if (!runsInTerminal) setStates((previous) => ({ ...previous, [step.id]: "error" }));
      setErrorOutput(String(error));
    } finally {
      actionInFlight.current = false;
    }
  };

  /** Re-run the setup check after a terminal-driven step may have finished. */
  const checkNow = async () => {
    if (
      checking ||
      busy ||
      checkInFlight.current ||
      actionInFlight.current ||
      transitionLocked() ||
      Date.now() < checkGuardUntil.current
    ) {
      return;
    }
    checkGuardUntil.current = Date.now() + ACTIVATION_GUARD_MS;
    checkInFlight.current = true;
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
      checkInFlight.current = false;
      setChecking(false);
    }
  };

  const jumpTo = (index: number) => {
    if (busy || checking || actionInFlight.current || transitionLocked()) return;
    if (index !== current || finished) armTransitionGuard();
    setCurrent(index);
    setFinished(false);
    setErrorOutput(null);
  };

  const next = () => {
    if (busy || checking || actionInFlight.current || transitionLocked()) return;
    if (current === SETUP_STEPS.length - 1) {
      setFinished(true);
      armTransitionGuard();
    } else {
      jumpTo(current + 1);
    }
  };

  const back = () => {
    if (busy || checking || actionInFlight.current || transitionLocked()) return;
    setCurrent((value) => value - 1);
    setErrorOutput(null);
    armTransitionGuard();
  };

  const exitSetup = () => {
    if (
      handoffRequested.current ||
      busy ||
      checking ||
      actionInFlight.current ||
      transitionLocked()
    ) {
      return;
    }
    handoffRequested.current = true;
    onDone();
  };

  return (
    <section className="setup-flow" aria-labelledby="setup-title">
      <h2 id="setup-title">Setup</h2>
      <ol className="steps" aria-label="Setup steps">
        {SETUP_STEPS.map((item, index) => (
          <li key={item.id}>
            <button
              className={
                `${current === index && !finished ? "current" : ""} ${isDone(item) ? "complete" : ""}`.trim() ||
                undefined
              }
              aria-current={current === index && !finished ? "step" : undefined}
              aria-label={`Step ${index + 1}: ${item.label}`}
              disabled={busy || checking}
              onClick={() => jumpTo(index)}
            >
              <span className="step-number">
                {isDone(item) ? <Icon name="check" size={16} /> : index + 1}
              </span>{" "}
              {item.label}
            </button>
          </li>
        ))}
      </ol>
      {finished ? (
        <div className="panel setup-finish">
          <span className={`empty-icon ${allDone ? "green" : ""}`}>
            <Icon name={allDone ? "check" : "shield"} size={34} />
          </span>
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
            <button className="btn primary" onClick={exitSetup}>
              Start using Sandy <Icon name="arrow" size={18} />
            </button>
          </div>
        </div>
      ) : (
        <div className="panel step-card" aria-busy={busy || checking}>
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
                  <span className="spinner" /> Setting up SSH access…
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
              <button className="btn" disabled={busy || checking} onClick={back}>
                Back
              </button>
            )}
            {runsInTerminal && !done ? (
              <>
                <button
                  className={`btn ${terminalOpened ? "" : "primary"}`}
                  onClick={() => void run()}
                >
                  {terminalOpened ? "Reopen install" : step.action}
                  <Icon name="terminal" size={16} />
                </button>
                <button
                  className={`btn ${terminalOpened ? "primary" : ""}`}
                  disabled={checking}
                  onClick={() => void checkNow()}
                >
                  {checking ? <span className="spinner" /> : <Icon name="refresh" size={16} />}
                  {checking ? "Checking…" : "Check install"}
                </button>
              </>
            ) : done && !failed ? (
              <>
                <button className="btn primary" disabled={busy || checking} onClick={next}>
                  {current === SETUP_STEPS.length - 1 ? "Finish setup" : "Continue"}
                  <Icon name="arrow" size={17} />
                </button>
                {!runsInTerminal && (
                  <button
                    className="textbtn"
                    disabled={busy || checking}
                    onClick={() => void run()}
                  >
                    Run again
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  className="btn primary"
                  disabled={busy || checking || needsCli}
                  onClick={() => void run()}
                >
                  {busy ? <span className="spinner" /> : null}
                  {failed ? "Try again" : step.action}
                  {!busy && <Icon name="arrow" size={17} />}
                </button>
                <button className="textbtn" disabled={busy || checking} onClick={next}>
                  Decide later
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {!finished && (
        <div className="setup-footer">
          <button className="textbtn" disabled={busy || checking} onClick={exitSetup}>
            Set up later
          </button>
        </div>
      )}
    </section>
  );
}
