import type { KitOption } from "../kit";

export function KitDetails({ kit }: { kit: KitOption }) {
  return (
    <span className="option-body">
      <span className="option-title">
        <strong>{kit.name}</strong>
        {kit.reference && <span className="badge violet">{kit.reference}</span>}
      </span>
      {kit.description && <span className="help intro">{kit.description}</span>}
    </span>
  );
}
