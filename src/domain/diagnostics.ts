export { readDebugLog, clearDebugLog, debugLogDir } from "./ipc/settings";

export interface DebugLogEntry {
  timestamp: string;
  kind: string;
  summary: string;
  detail?: string;
  outcome?: "ok" | "error";
}

/** A partial last line or one malformed record must not hide earlier diagnostics. */
export function parseLog(log: string): DebugLogEntry[] {
  const entries: DebugLogEntry[] = [];
  for (const line of log.split("\n")) {
    if (!line.trim()) continue;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      continue;
    }
    if (
      typeof value !== "object" ||
      value === null ||
      !("timestamp" in value) ||
      typeof value.timestamp !== "string" ||
      !("summary" in value) ||
      typeof value.summary !== "string" ||
      !("kind" in value) ||
      typeof value.kind !== "string"
    )
      continue;
    entries.push({
      timestamp: value.timestamp,
      summary: value.summary,
      kind: value.kind,
      detail: "detail" in value && typeof value.detail === "string" ? value.detail : undefined,
      outcome:
        "outcome" in value && (value.outcome === "ok" || value.outcome === "error")
          ? value.outcome
          : undefined,
    });
  }
  return entries;
}
