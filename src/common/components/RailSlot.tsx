import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";

interface RailSlotContextValue {
  slot: HTMLElement | null;
  setSlot: (node: HTMLElement | null) => void;
}

const RailSlotContext = createContext<RailSlotContextValue>({
  slot: null,
  setSlot: () => {},
});

/**
 * Connects the app shell's left rail to an active multi-step workflow pane so
 * step progression can sit vertically in the rail on wide viewports without
 * coupling feature slices to AppShell.
 */
export function RailSlotProvider({ children }: { children: ReactNode }) {
  const [slot, setSlotState] = useState<HTMLElement | null>(null);
  const setSlot = useCallback((node: HTMLElement | null) => {
    setSlotState(node);
  }, []);
  const value = useMemo<RailSlotContextValue>(() => ({ slot, setSlot }), [slot, setSlot]);
  return <RailSlotContext.Provider value={value}>{children}</RailSlotContext.Provider>;
}

export function useRailSlot() {
  return useContext(RailSlotContext).slot;
}

export function useRailSlotTarget() {
  return useContext(RailSlotContext).setSlot;
}
