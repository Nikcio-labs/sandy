import type { KitOption } from "../kit";
import { kitLabel } from "../kit";

export function KitDetails({ kit }: { kit: KitOption }) {
  return (
    <span className="option-body">
      <span className="option-title">
        <strong>{kitLabel(kit)}</strong>
        {kit.reference && <span className="badge accent">{kit.reference}</span>}
      </span>
      {kit.description && <span className="help intro">{kit.description}</span>}
    </span>
  );
}
