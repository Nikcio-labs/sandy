export const methods = [
  { id: "desktop", label: "Sandy Desktop" },
  { id: "vscode", label: "VS Code" },
  { id: "terminal", label: "Terminal" },
  { id: "opencode", label: "OpenCode Desktop" },
] as const;
export type Method = (typeof methods)[number]["id"];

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
