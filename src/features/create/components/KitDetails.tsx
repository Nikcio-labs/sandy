import type { KitOption } from "../kit";

export function KitDetails({ kit }: { kit: KitOption }) {
  return (
    <span className="option-body">
      <span className="option-title">
        <strong>{kit.name}</strong>
        <span className="badge violet">
          Kit v{kit.schemaVersion} ·{" "}
          {kit.kind === "workload" ? "Workload" : kit.kind === "agent" ? "Agent" : "Mixin"}
        </span>
      </span>
      <span className="help intro">{kit.description || "No description provided."}</span>
      <code className="option-source">{kit.source}</code>
      {kit.requiredAgent && <span className="help">Requires agent: {kit.requiredAgent}</span>}
    </span>
  );
}
