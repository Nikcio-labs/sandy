import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";

interface TitlebarSlotContextValue {
  /** True when mounted inside the app shell; standalone stories and tests render inline headers instead. */
  managed: boolean;
  slot: HTMLElement | null;
  setSlot: (node: HTMLElement | null) => void;
}

const TitlebarSlotContext = createContext<TitlebarSlotContextValue>({
  managed: false,
  slot: null,
  setSlot: () => {},
});

/**
 * Connects the app shell's title bar to whichever full-window pane is open so
 * pane back navigation, title, and header actions share the top bar with the
 * window controls without coupling shared components or features to AppShell.
 */
export function TitlebarSlotProvider({ children }: { children: ReactNode }) {
  const [slot, setSlotState] = useState<HTMLElement | null>(null);
  const setSlot = useCallback((node: HTMLElement | null) => {
    setSlotState(node);
  }, []);
  const value = useMemo<TitlebarSlotContextValue>(
    () => ({ managed: true, slot, setSlot }),
    [slot, setSlot],
  );
  return <TitlebarSlotContext.Provider value={value}>{children}</TitlebarSlotContext.Provider>;
}

export function useTitlebarSlot() {
  const { managed, slot } = useContext(TitlebarSlotContext);
  return { managed, slot };
}

export function useTitlebarSlotTarget() {
  return useContext(TitlebarSlotContext).setSlot;
}
