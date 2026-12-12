import type { KitOption } from "../kit";
import { displayText } from "../../../common/lib/displayText";

export function KitDetails({ kit }: { kit: KitOption }) {
  return (
    <span className="option-body">
      <span className="option-title">
        <strong>{displayText(kit.name)}</strong>
        {kit.reference && <span className="badge violet">{displayText(kit.reference)}</span>}
      </span>
      {kit.description && <span className="help intro">{displayText(kit.description)}</span>}
    </span>
  );
}
