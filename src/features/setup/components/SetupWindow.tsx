import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../../common/components/Button";
import { getCurrentWindow } from "../../../common/platform";
import type { SetupStatus } from "../../../domain/sandbox";
import { checkSetup, closeSplash, quitApp, revealMain } from "../../../domain/sandbox";
import Icon from "../../../common/components/Icon";
import logo from "../../../assets/logo.png";
import { announceSetupDone } from "../handoff";
import { isSetupComplete } from "../setupSteps";
import SetupWizard from "./SetupWizard";

/** The dedicated first-run setup window. */
export default function SetupWindow() {
  const [decided, setDecided] = useState(false);
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [handedOff, setHandedOff] = useState(false);
  const wizardShown = useRef(false);

  const handOff = useCallback((announce: boolean) => {
    setHandedOff(true);
    const reveal = revealMain().catch(() => {});
    if (announce) void reveal.then(() => announceSetupDone().catch(() => {}));
    void reveal.then(() => getCurrentWindow().hide());
  }, []);

  const decide = useCallback(
    (next: SetupStatus | null, announce: boolean) => {
      setStatus(next);
      setDecided(true);
      if (next && isSetupComplete(next)) {
        if (!wizardShown.current) handOff(announce);
        return;
      }
      wizardShown.current = true;
      void closeSplash()
        .catch(() => {})
        .then(() => getCurrentWindow().show());
    },
    [handOff],
  );

  useEffect(() => {
    let active = true;
    void checkSetup()
      .then((next) => {
        if (active) decide(next, false);
      })
      .catch(() => {
        if (active) handOff(false);
      });
    return () => {
      active = false;
    };
  }, [decide, handOff]);

  useEffect(() => {
    const window = getCurrentWindow();
    const registered = window.onFocusChanged(({ payload: focused }) => {
      if (!focused || document.visibilityState !== "visible") return;
      setHandedOff(false);
      void checkSetup()
        .then((next) => decide(next, true))
        .catch(() => handOff(true));
    });
    void registered.catch(() => {});
    return () => {
      void registered.then((stop) => stop()).catch(() => {});
    };
  }, [decide, handOff]);

  if (!decided || handedOff || !status) return null;

  return (
    <div className="setupwindow flex h-dvh select-none flex-col bg-paper">
      <header
        className="setupwindow-bar flex h-10 shrink-0 items-center gap-2 pl-5 font-display text-subhead font-bold tracking-[-0.5px] [@media(max-height:580px)]:h-9"
        data-tauri-drag-region
      >
        <img src={logo} alt="" className="size-[22px]" />
        <span>Sandy</span>
        <Button
          variant="icon"
          className="setupwindow-close ml-auto mr-0 h-full w-10 rounded-none p-0 text-faint hover:not-disabled:bg-red-soft hover:not-disabled:text-red [@media(max-height:580px)]:w-9"
          aria-label="Quit Sandy"
          onClick={() => void quitApp().catch(() => {})}
        >
          <Icon name="close" size={12} />
        </Button>
      </header>
      <div className="setupwindow-body flex-1 select-text overflow-auto px-7 py-[25px] max-narrow:px-4 max-narrow:py-5 [@media(max-height:580px)]:py-2 [@media(max-height:580px)]:[&_.actionbar]:mt-2.5 [@media(max-height:580px)]:[&_.setup-flow_h2]:mb-1 [@media(max-height:580px)]:[&_.setup-flow_h2]:text-[23px] [@media(max-height:580px)]:[&_.setup-footer]:mt-2.5 [@media(max-height:580px)]:[&_.step-card]:p-4 [@media(max-height:580px)]:[&_.step-description]:mb-2.5 [@media(max-height:580px)]:[&_.step-guide]:mb-2.5 [@media(max-height:580px)]:[&_.steps]:mb-2.5 [&_.setup-flow]:mx-auto [&_.setup-flow]:max-w-[640px]">
        <SetupWizard
          status={status}
          onCheckSetup={checkSetup}
          onDone={() => handOff(wizardShown.current)}
        />
      </div>
    </div>
  );
}
