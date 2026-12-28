export type Method = "terminal" | "desktop" | "opencode" | "vscode";
export type DialogMethod = Extract<Method, "terminal" | "opencode">;

export const methods = [
  { id: "desktop", label: "Sandy Desktop" },
  { id: "vscode", label: "VS Code" },
  { id: "terminal", label: "Terminal" },
  { id: "opencode", label: "OpenCode Desktop" },
] as const;

const storageKey = "sandy.openMethod";
export function lastMethod(): Method {
  try {
    const saved = localStorage.getItem(storageKey);
    return methods.find(({ id }) => id === saved)?.id ?? "desktop";
  } catch {
    return "desktop";
  }
}

export function rememberMethod(method: Method) {
  try {
    localStorage.setItem(storageKey, method);
  } catch {
    // The dashboard still remembers the selection for this visit when storage is disabled.
  }
}

export function ConnectionMethods({
  method,
  busy,
  onSelect,
}: {
  method: DialogMethod;
  busy: boolean;
  onSelect: (method: DialogMethod) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label="Connection method">
      {methods
        .filter((item) => item.id === "terminal" || item.id === "opencode")
        .map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={method === item.id}
            aria-controls="connection-method"
            aria-disabled={busy || undefined}
            onClick={() => {
              if (busy) return;
              onSelect(item.id);
            }}
          >
            {item.label}
          </button>
        ))}
    </div>
  );
}
