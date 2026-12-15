import { Dunes } from "../../../common/components/Dunes";
import "./SandboxInspectorPlaceholder.css";

/**
 * The wide board's inspector column while the list has no selectable row, so
 * the list does not narrow or move when the first read lands. It reserves the
 * header and action area only: the real inspector's height depends on the
 * selected sandbox and grows downward without shifting anything.
 */
export function SandboxInspectorPlaceholder() {
  return (
    <aside className="panel inspector-placeholder" aria-hidden="true">
      <Dunes awake={false} />
      <div className="insplaceholder-head">
        <span className="bone insplaceholder-avatar" />
        <span className="bone insplaceholder-name" />
      </div>
      <div className="insplaceholder-body">
        <span className="bone insplaceholder-primary" />
        <div className="insplaceholder-actions">
          <span className="bone" />
          <span className="bone" />
        </div>
        <span className="bone line insplaceholder-meta" />
      </div>
    </aside>
  );
}
