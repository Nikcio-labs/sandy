export const methods = [
  { id: "terminal", label: "Terminal" },
  { id: "vscode", label: "VS Code" },
  { id: "opencode", label: "OpenCode Desktop" },
] as const;
export type Method = (typeof methods)[number]["id"];

const storageKey = "sandy.openMethod";

export function lastMethod(): Method {
  try {
    const saved = localStorage.getItem(storageKey);
    return methods.find(({ id }) => id === saved)?.id ?? "terminal";
  } catch {
    return "terminal";
  }
}

export function rememberMethod(method: Method) {
  try {
    localStorage.setItem(storageKey, method);
  } catch {
    // The dashboard still remembers the selection for this visit when storage is disabled.
  }
}
