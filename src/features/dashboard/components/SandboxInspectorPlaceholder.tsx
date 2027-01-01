import { Dunes } from "../../../common/components/Dunes";
import { Panel } from "../../../common/components/Panel";
import { Skeleton } from "../../../common/components/Progress";

/** The wide board's inspector column while the list has no selectable row. */
export function SandboxInspectorPlaceholder() {
  return (
    <Panel as="aside" className="inspector-placeholder overflow-hidden" aria-hidden="true">
      <Dunes awake={false} />
      <div className="insplaceholder-head flex items-center gap-4 px-5 pb-4 pt-[14px]">
        <Skeleton className="insplaceholder-avatar size-[52px] shrink-0 rounded-full" />
        <Skeleton className="insplaceholder-name h-[17px] w-[62%]" />
      </div>
      <div className="insplaceholder-body flex flex-col gap-2.5 px-5 pb-5 pt-1.5">
        <Skeleton className="insplaceholder-primary h-10" />
        <div className="insplaceholder-actions grid grid-cols-2 gap-2.5">
          <Skeleton className="h-[34px]" />
          <Skeleton className="h-[34px]" />
        </div>
        <Skeleton className="line insplaceholder-meta mt-1.5 h-[10px] w-[45%]" />
      </div>
    </Panel>
  );
}
