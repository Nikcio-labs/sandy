import { useEffect, useRef, useState, type MouseEvent } from "react";
import { ActionBar } from "../../../common/components/ActionBar";
import { EmptyIcon } from "../../../common/components/EmptyState";
import { Panel } from "../../../common/components/Panel";
import { Steps } from "../../../common/components/Steps";
import { Button } from "../../../common/components/Button";
import { Spinner } from "../../../common/components/Progress";
import type { SetupStatus } from "../../../domain/sandbox";
import { setupSsh } from "../../../domain/sandbox";
import Icon from "../../../common/components/Icon";
import { SETUP_STEPS, type SetupStep } from "../setupSteps";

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
  const [sshBusy, setSshBusy] = useState(false);
  const [sshFailed, setSshFailed] = useState(false);
  const step = SETUP_STEPS[current];
  const busy = Object.values(states).includes("running");
  // Refs reject duplicate activations synchronously, before React paints a disabled button or swaps the actionbar under a double-click.
  const transitionGuardUntil = useRef(0);
  const actionGuardUntil = useRef(0);
  const checkGuardUntil = useRef(0);
  const actionInFlight = useRef(false);
  const checkInFlight = useRef(false);
  const handoffRequested = useRef(false);
  // Bumped whenever a pending action is abandoned so its late result cannot touch the wizard.
  const runGeneration = useRef(0);
  const transitionLocked = (event?: MouseEvent<HTMLButtonElement>) =>
    Boolean(event && event.detail > 1 && Date.now() < transitionGuardUntil.current);
  const armTransitionGuard = () => {
    transitionGuardUntil.current = Date.now() + ACTIVATION_GUARD_MS;
  };
  const isDone = (item: SetupStep) => item.isDone(status) || states[item.id] === "done";
  const allDone = SETUP_STEPS.every(isDone);
  const done = isDone(step);
  const failed = states[step.id] === "error" || errorOutput !== null;
  const runsInTerminal = step.id === "install";
  const terminalOpened = states[step.id] === "opened";
  const needsCli = current > 0 && !isDone(SETUP_STEPS[0]);
  const loginStep = SETUP_STEPS.find((item) => item.id === "login")!;
  const loginDone = isDone(loginStep);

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

  const invalidateRun = () => {
    actionInFlight.current = false;
    runGeneration.current += 1;
  };

  const abandonRun = () => {
    if (!actionInFlight.current) return;
    invalidateRun();
    setStates((previous) => {
      const next = { ...previous };
      for (const [id, state] of Object.entries(next)) {
        if (state === "running") delete next[id];
      }
      return next;
    });
  };

  useEffect(() => {
    return () => {
      // A login awaiting browser OAuth can resolve after the wizard unmounts on Set up later / Start using Sandy; drop its result.
      actionInFlight.current = false;
      runGeneration.current += 1;
    };
  }, []);

  const run = async (event?: MouseEvent<HTMLButtonElement>) => {
    if (
      busy ||
      checking ||
      actionInFlight.current ||
      checkInFlight.current ||
      transitionLocked(event) ||
      Date.now() < actionGuardUntil.current
    ) {
      return;
    }
    actionGuardUntil.current = Date.now() + ACTIVATION_GUARD_MS;
    if (runsInTerminal) {
      actionInFlight.current = true;
      setErrorOutput(null);
      try {
        await step.run();
        setStates((previous) => ({ ...previous, [step.id]: "opened" }));
      } catch (error) {
        setErrorOutput(String(error));
      } finally {
        actionInFlight.current = false;
      }
      return;
    }
    const generation = ++runGeneration.current;
    actionInFlight.current = true;
    setErrorOutput(null);
    setStates((previous) => ({ ...previous, [step.id]: "running" }));
    try {
      await step.run();
      if (generation !== runGeneration.current) return;
      // Login waits on browser OAuth and can legitimately take minutes; only its own result or leaving the step ends the pending state.
      await onCheckSetup();
      if (generation !== runGeneration.current) return;
      actionInFlight.current = false;
      setStates((previous) => ({ ...previous, [step.id]: "done" }));
    } catch (error) {
      if (generation !== runGeneration.current) return;
      actionInFlight.current = false;
      setStates((previous) => ({ ...previous, [step.id]: "error" }));
      setErrorOutput(String(error));
    }
  };

  const checkNow = async (event?: MouseEvent<HTMLButtonElement>) => {
    if (
      checking ||
      busy ||
      checkInFlight.current ||
      actionInFlight.current ||
      transitionLocked(event) ||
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

  const jumpTo = (index: number, event?: MouseEvent<HTMLButtonElement>) => {
    if (checking || transitionLocked(event)) return;
    if (index !== current) abandonRun();
    if (index !== current || finished) armTransitionGuard();
    setCurrent(index);
    setFinished(false);
    setErrorOutput(null);
  };

  const next = (event?: MouseEvent<HTMLButtonElement>) => {
    if (checking || transitionLocked(event)) return;
    abandonRun();
    if (current === SETUP_STEPS.length - 1) {
      setFinished(true);
      armTransitionGuard();
    } else {
      jumpTo(current + 1, event);
    }
  };

  const back = (event?: MouseEvent<HTMLButtonElement>) => {
    if (checking || transitionLocked(event)) return;
    abandonRun();
    setCurrent((value) => value - 1);
    setErrorOutput(null);
    armTransitionGuard();
  };

  const exitSetup = (event?: MouseEvent<HTMLButtonElement>) => {
    if (handoffRequested.current || checking || transitionLocked(event)) return;
    handoffRequested.current = true;
    invalidateRun();
    onDone();
  };

  return (
    <section className="setup-flow" aria-labelledby="setup-title">
      <h2 id="setup-title" className="mb-4 mt-0 text-[30px] tracking-[-0.8px] max-compact:text-[22px]">
        Setup
      </h2>
      <Steps
        className="mb-6 grid-cols-2"
        aria-label="Setup steps"
        items={SETUP_STEPS.map((item, index) => ({
          label: item.label,
          accessibleLabel: `Step ${index + 1}: ${item.label}`,
          complete: isDone(item),
        }))}
        current={finished ? null : current}
        disabled={checking}
        onSelect={jumpTo}
      />
      {finished ? (
        <Panel className="setup-finish px-[26px] py-10 text-center">
          <EmptyIcon tone={allDone ? "green" : "brand"}>
            <Icon name={allDone ? "check" : "shield"} size={34} />
          </EmptyIcon>
          <h3 className="mb-3 mt-1 text-title-compact tracking-[-0.5px]">
            {allDone
              ? "You’re all set"
              : `${SETUP_STEPS.filter((item) => !isDone(item)).length} step${
                  SETUP_STEPS.filter((item) => !isDone(item)).length === 1 ? "" : "s"
                } left for later`}
          </h3>
          <p className="text-body-sm text-muted">
            {allDone
              ? "Your sandbox tools are configured and ready to use."
              : "You can use Sandy now; the remaining steps can wait."}
          </p>
          <ActionBar className="justify-center">
            <Button variant="primary" onClick={exitSetup}>
              Start using Sandy <Icon name="arrow" size={18} />
            </Button>
          </ActionBar>
        </Panel>
      ) : (
        <Panel className="step-card p-[25px] max-compact:px-4 max-compact:py-5" aria-busy={busy || checking}>
          <h3 className="mb-3 text-title-compact tracking-[-0.6px] max-compact:text-[22px]">{step.title}</h3>
          <p className="step-description mb-[18px] text-label leading-[1.7] text-muted">
            {step.description}
          </p>
          {!done && step.guide && (
            <ul className="step-guide mb-[18px] list-none p-0 text-label leading-[1.9] text-muted">
              {step.guide.map((line) => (
                <li
                  key={line}
                  className="flex items-baseline gap-2 before:size-[5px] before:shrink-0 before:-translate-y-[2px] before:rounded-full before:bg-brand before:content-['']"
                >
                  {line}
                </li>
              ))}
            </ul>
          )}
          <div className="step-feedback mb-1 mt-[14px] min-h-6 empty:hidden" aria-live="polite">
            {failed ? (
              <p className="step-note failure m-0 flex items-center gap-2 text-body-sm leading-[1.7] text-red">
                Something didn’t go through. You can try again.
              </p>
            ) : done ? (
              <p className="step-note success m-0 flex items-center gap-2 text-body-sm leading-[1.7] text-green">
                <Icon name="check" size={18} />
                {states[step.id] === "done" || runsInTerminal
                  ? "Done — you’re good to go."
                  : "Already set up on this computer. One less thing to do!"}
              </p>
            ) : needsCli ? (
              <p className="step-note m-0 flex items-center gap-2 text-body-sm leading-[1.7] text-muted">
                Install the CLI in step 1 before running this step.
              </p>
            ) : null}
          </div>
          {current === SETUP_STEPS.indexOf(loginStep) && (
            <p className="step-note m-0 flex items-center gap-2 text-body-sm leading-[1.7] text-muted" role="status">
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
            <details className="step-output failure mt-3 text-meta text-red" open>
              <summary className="cursor-pointer">View error details</summary>
              <pre tabIndex={0} className="max-h-[120px] bg-red-soft text-red">
                {errorOutput}
              </pre>
            </details>
          )}
          <ActionBar className="gap-3">
            {current > 0 && (
              <Button disabled={checking} onClick={back}>
                Back
              </Button>
            )}
            {runsInTerminal && !done ? (
              <>
                <Button variant={terminalOpened ? "standard" : "primary"} onClick={(event) => void run(event)}>
                  {terminalOpened ? "Reopen install" : step.action}
                  <Icon name="terminal" size={16} />
                </Button>
                <Button
                  variant={terminalOpened ? "primary" : "standard"}
                  disabled={checking}
                  onClick={(event) => void checkNow(event)}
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
                  <Button variant="text" disabled={busy || checking} onClick={(event) => void run(event)}>
                    Run again
                  </Button>
                )}
              </>
            ) : (
              <>
                <Button
                  variant="primary"
                  disabled={busy || checking || needsCli}
                  onClick={(event) => void run(event)}
                >
                  {busy ? <Spinner /> : null}
                  {failed ? "Try again" : step.action}
                  {!busy && <Icon name="arrow" size={17} />}
                </Button>
                <Button variant="text" disabled={checking} onClick={next}>
                  Decide later
                </Button>
              </>
            )}
          </ActionBar>
        </Panel>
      )}
      {!finished && (
        <div className="setup-footer mt-[18px] flex justify-end">
          <Button variant="text" disabled={checking} onClick={exitSetup}>
            Set up later
          </Button>
        </div>
      )}
    </section>
  );
}
