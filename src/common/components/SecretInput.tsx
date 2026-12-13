import { useId, useState, type InputHTMLAttributes, type Ref } from "react";
import Icon from "./Icon";

export function SecretInput({
  inputRef,
  className,
  autoComplete = "new-password",
  disabled,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  inputRef?: Ref<HTMLInputElement>;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <span className={className ? `secret-input ${className}` : "secret-input"}>
      <input
        {...props}
        ref={inputRef}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        disabled={disabled}
      />
      <button
        type="button"
        className="iconbtn secret-toggle"
        disabled={disabled}
        aria-label={visible ? "Hide value" : "Show value"}
        aria-pressed={visible}
        // Keep pointer focus where it is instead of moving it onto the toggle button.
        onPointerDown={(event) => event.preventDefault()}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setVisible((current) => !current)}
      >
        <Icon name={visible ? "eye-off" : "eye"} size={16} />
      </button>
    </span>
  );
}

export function SecretField({
  label,
  help,
  id: providedId,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label: string;
  help?: string;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const generatedId = useId();
  const inputId = providedId ?? generatedId;
  const helpId = help ? `${inputId}-help` : undefined;
  const describedBy = [props["aria-describedby"], helpId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="field">
      <label htmlFor={inputId}>{label}</label>
      <SecretInput {...props} id={inputId} aria-describedby={describedBy} />
      {help && (
        <span className="help" id={helpId}>
          {help}
        </span>
      )}
    </div>
  );
}
