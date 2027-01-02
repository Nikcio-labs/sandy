import { Badge } from "../../../common/components/Badge";
import { OptionCardBody, OptionCardTitle } from "../../../common/components/OptionCard";
import type { KitOption } from "../kit";
import { kitLabel } from "../kit";

export function KitDetails({ kit }: { kit: KitOption }) {
  return (
    <OptionCardBody>
      <OptionCardTitle>
        <strong>{kitLabel(kit)}</strong>
        {kit.reference && <Badge variant="accent">{kit.reference}</Badge>}
      </OptionCardTitle>
      {kit.description && (
        <span className="help intro m-0 block text-body-sm font-normal leading-normal text-muted [overflow-wrap:anywhere]">
          {kit.description}
        </span>
      )}
    </OptionCardBody>
  );
}
