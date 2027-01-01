import { Badge } from "../../../common/components/Badge";
import type { KitOption } from "../kit";
import { kitLabel } from "../kit";

export function KitDetails({ kit }: { kit: KitOption }) {
  return (
    <span className="option-body flex min-w-0 flex-1 flex-col gap-2">
      <span className="option-title flex flex-wrap items-center gap-2 text-body-sm font-semibold leading-normal [overflow-wrap:anywhere]">
        <strong>{kitLabel(kit)}</strong>
        {kit.reference && <Badge variant="accent">{kit.reference}</Badge>}
      </span>
      {kit.description && (
        <span className="help intro m-0 block text-body-sm font-normal leading-normal text-muted [overflow-wrap:anywhere]">
          {kit.description}
        </span>
      )}
    </span>
  );
}
