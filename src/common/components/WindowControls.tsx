import { getCurrentWindow } from "../platform";
import Icon from "./Icon";

export function WindowControls() {
  const window = getCurrentWindow();
  return (
    <div className="wincontrols">
      <button
        type="button"
        aria-label="Minimize window"
        onClick={() => void window.minimize().catch(() => {})}
      >
        <span className="wincontrol-minimize" />
      </button>
      <button
        type="button"
        aria-label="Maximize or restore window"
        onClick={() => void window.toggleMaximize().catch(() => {})}
      >
        <span className="wincontrol-maximize" />
      </button>
      <button
        type="button"
        aria-label="Close window"
        onClick={() => void window.close().catch(() => {})}
      >
        <Icon name="close" size={12} />
      </button>
    </div>
  );
}
