import { Dunes } from "../../../common/components/Dunes";
import { Panel } from "../../../common/components/Panel";

/** The wide board's inspector column while the list has no selectable row. */
export function SandboxInspectorPlaceholder() {
  return (
    <Panel as="aside" className="inspector-placeholder overflow-hidden" aria-hidden="true">
      <Dunes awake={false} />
      <div className="insplaceholder-head flex items-center gap-4 px-5 pb-4 pt-[14px]">
        <span className="bone insplaceholder-avatar size-[52px] shrink-0 rounded-full bg-surface-sunken" />
        <span className="bone insplaceholder-name h-[17px] w-[62%] rounded-[5px] bg-surface-sunken" />
      </div>
      <div className="insplaceholder-body flex flex-col gap-2.5 px-5 pb-5 pt-1.5">
        <span className="bone insplaceholder-primary h-10 rounded-[5px] bg-surface-sunken" />
        <div className="insplaceholder-actions grid grid-cols-2 gap-2.5">
          <span className="bone h-[34px] rounded-[5px] bg-surface-sunken" />
          <span className="bone h-[34px] rounded-[5px] bg-surface-sunken" />
        </div>
        <span className="bone line insplaceholder-meta mt-1.5 h-[10px] w-[45%] rounded-[5px] bg-surface-sunken" />
      </div>
    </Panel>
  );
}
