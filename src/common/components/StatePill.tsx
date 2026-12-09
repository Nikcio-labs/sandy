import { stateKind } from "../lib/sandboxState";
import "./StatePill.css";

export function StatePill({ state }: { state: string }) {
  const label = state.replace(/^[•○]\s*/, "").trim() || "Unknown";
  return (
    <span className={`state ${stateKind(state)}`}>
      <span className="dot" aria-hidden="true" />
      {label.charAt(0).toUpperCase() + label.slice(1)}
    </span>
  );
}
