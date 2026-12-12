import type { TauriMock } from "../tauri-mock";

export const scenarios = ["ready", "empty", "setup", "login", "restart", "clipboard", "update", "error"] as const;

export function defaultWindow(scenario: string) {
  return scenario === "setup" || scenario === "login" ? "setup" : "main";
}

type Reply = { result: unknown } | { error: string } | { pending: true };

function isReply(value: unknown): value is Reply {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 1) return false;
  return (
    "result" in value ||
    ("error" in value && typeof value.error === "string") ||
    ("pending" in value && value.pending === true)
  );
}

export function parseOverrides(text: string): Record<string, Reply> {
  return validateOverrides(JSON.parse(text.trim() || "{}"));
}

export function validateOverrides(parsed: unknown): Record<string, Reply> {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Expected a JSON object keyed by command name.");
  }
  const replies: Record<string, Reply> = Object.create(null) as Record<string, Reply>;
  for (const [command, value] of Object.entries(parsed)) {
    if (!command.trim() || !isReply(value)) {
      throw new Error(`Use one result, error string or pending: true for "${command}".`);
    }
    replies[command] = value;
  }
  return replies;
}

export function applyOverrides(mock: TauriMock, replies: Record<string, Reply>) {
  for (const [command, reply] of Object.entries(replies)) {
    mock.handle(command, () => {
      if ("error" in reply) throw new Error(reply.error);
      if ("pending" in reply) return new Promise<never>(() => {});
      return structuredClone(reply.result);
    });
  }
}
