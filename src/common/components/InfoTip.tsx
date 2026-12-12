import Icon from "./Icon";
import "./InfoTip.css";

/**
 * A small info icon whose explanation appears on hover or keyboard focus.
 * The trigger stays a focusable span rather than a button so it can sit
 * inside a clickable option card without nesting one control in another.
 */
export default function InfoTip({ label, className }: { label: string; className?: string }) {
  return (
    <span className={className ? `infotip ${className}` : "infotip"}>
      <span className="infotip-trigger" role="img" tabIndex={0} aria-label={label}>
        <Icon name="info" size={15} />
      </span>
      <span className="infotip-bubble" aria-hidden="true">
        {label}
      </span>
    </span>
  );
}
