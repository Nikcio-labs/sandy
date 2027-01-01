import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge } from "../../../common/components/Badge";
import { Spinner } from "../../../common/components/Progress";
import { Banner } from "../../../common/components/Banner";
import { Button } from "../../../common/components/Button";
import { openPath } from "../../../common/platform";
import { clearDebugLog, readDebugLog, debugLogDir, parseLog } from "../../../domain/diagnostics";
import { copyText } from "../../../common/lib/clipboard";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { SelectField } from "../../../common/components/SelectField";
import Icon from "../../../common/components/Icon";
import {
  ActionBar,
  ActionGroup,
  SectionHeader,
  StatusLine,
} from "../../../common/components/ActionBar";
import { cn } from "../../../common/lib/cn";

type LevelFilter = "all" | "errors";

function formatTimestamp(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;
  return date.toLocaleString();
}

/** Friendly labels for the app's own log targets; dependency crates fall back to their target name verbatim. */
const KIND_LABELS: Record<string, string> = {
  cli: "CLI",
  http: "HTTP",
  command: "Command",
  app: "App",
  sandy: "App",
};

const RENDER_LIMIT = 300;

/** Settings → Advanced: the Sandy diagnostic log. Every CLI invocation, discovery API request, command result, and error is recorded to a capped JSON Lines file managed by the backend. */
export default function Advanced() {
  const [log, setLog] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState<LevelFilter>("all");
  const [copied, setCopied] = useState(false);
  const [copiedDir, setCopiedDir] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    try {
      setLog(await readDebugLog());
    } catch (failure) {
      setError(String(failure));
    } finally {
      setLoading(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    setShowAll(false);
    await load();
  }, [load]);

  useEffect(() => {
    void load();
  }, [load]);

  const entries = useMemo(() => parseLog(log ?? ""), [log]);
  const visible = useMemo(
    () => (filter === "errors" ? entries.filter((entry) => entry.outcome === "error") : entries),
    [entries, filter],
  );
  // The log file is appended oldest first, so reverse for a newest-first view; older entries are behind "Show older".
  const rendered = useMemo(() => {
    const newestFirst = [...visible].reverse();
    return showAll ? newestFirst : newestFirst.slice(0, RENDER_LIMIT);
  }, [visible, showAll]);
  const errorCount = useMemo(
    () => entries.filter((entry) => entry.outcome === "error").length,
    [entries],
  );
  // The backend caps the file at 10 MiB; show how close it is. Encoding the whole (up to 10 MiB) string is expensive, so only redo it when the log actually changes, not on every render.
  const sizeLabel = useMemo(() => {
    const sizeBytes = log ? new TextEncoder().encode(log).length : 0;
    return sizeBytes > 1024 * 1024
      ? `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB of 10 MB`
      : `${Math.round(sizeBytes / 1024)} KB of 10 MB`;
  }, [log]);

  const copyLog = async () => {
    if (!log) return;
    try {
      await copyText(log);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice("Could not access the clipboard. Select the log text and copy it manually.");
    }
  };

  const copyLogDir = async () => {
    try {
      await copyText(await debugLogDir());
      setCopiedDir(true);
      setTimeout(() => setCopiedDir(false), 2000);
    } catch {
      setNotice("Could not access the clipboard. Select the log text and copy it manually.");
    }
  };

  const openLogDir = async () => {
    try {
      await openPath(await debugLogDir());
    } catch {
      setNotice("Could not open the log folder. Copy the folder path and open it manually.");
    }
  };

  const clear = async () => {
    setError(null);
    setNotice("");
    try {
      await clearDebugLog();
      await refresh();
      setNotice("Diagnostic log cleared.");
    } catch (failure) {
      setError(String(failure));
    }
  };

  return (
    <section className="group-body p-0" aria-labelledby="advanced-title" aria-busy={loading}>
      <SectionHeader>
        <div>
          <h3 id="advanced-title">Diagnostic log</h3>
        </div>
        {entries.length > 0 && (
          <Badge variant="pill">
            {errorCount > 0
              ? `${errorCount} error${errorCount === 1 ? "" : "s"}`
              : `${entries.length} entries`}
          </Badge>
        )}
      </SectionHeader>
      {loading && (
        <StatusLine>
          <Spinner /> Loading diagnostic log…
        </StatusLine>
      )}
      {error && (
        <ErrorBanner
          title="The diagnostic log could not be read."
          actionLabel="Try again"
          onAction={() => void refresh()}
        >
          <p>{error}</p>
        </ErrorBanner>
      )}
      {!loading && !error && (
        <>
          {entries.length === 0 ? (
            <Banner as="p" variant="note">
              Nothing logged yet. Entries appear as you use sandboxes, providers, and templates.
            </Banner>
          ) : (
            <>
              <div className="sticky top-[calc(-1*var(--pane-pad-y,20px))] z-[1] mb-0 mt-3.5 flex flex-wrap items-center justify-between gap-3.5 bg-paper py-2.5">
                <SelectField
                  containerClassName="mb-0 flex flex-row items-center gap-2 text-body-sm font-normal text-muted"
                  label="Show"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value as LevelFilter)}
                >
                  <option value="all">All entries</option>
                  <option value="errors">Errors only</option>
                </SelectField>
                <span className="mt-2 block text-body-sm font-normal leading-relaxed text-muted [overflow-wrap:anywhere]">
                  {visible.length === entries.length
                    ? `${entries.length} entries, ${sizeLabel}`
                    : `${visible.length} of ${entries.length} entries, ${sizeLabel}`}
                </span>
              </div>
              <div
                className="rounded-lg border border-line bg-surface py-1.5 shadow-panel"
                role="log"
                aria-label="Diagnostic log entries"
              >
                {rendered.map((entry, index) => (
                  <details key={`${entry.timestamp}-${index}`} className="debug-log-entry">
                    <summary className="flex cursor-pointer list-none items-center gap-2.5 px-3.5 py-[9px] text-body-sm leading-[1.5] [overflow-wrap:anywhere] hover:bg-surface-sunken max-[580px]:flex-wrap [&::-webkit-details-marker]:hidden">
                      <Badge
                        variant="accent"
                        className={cn(
                          "flex-none px-2 py-0.5",
                          entry.kind === "http" && "bg-green-soft text-green",
                          entry.kind === "command" && "bg-red-soft text-red",
                        )}
                      >
                        {KIND_LABELS[entry.kind] ?? entry.kind}
                      </Badge>
                      <span className={cn("flex-1", entry.outcome === "error" && "text-red")}>
                        {entry.summary}
                      </span>
                      <span className="flex-none whitespace-nowrap text-body-sm text-muted max-[580px]:w-full">
                        {formatTimestamp(entry.timestamp)}
                      </span>
                    </summary>
                    {entry.detail && (
                      <pre
                        tabIndex={0}
                        className="mb-2.5 ml-[52px] mr-3.5 mt-0 max-h-[260px] bg-surface-sunken"
                      >
                        {entry.detail}
                      </pre>
                    )}
                  </details>
                ))}
                {visible.length === 0 && <Banner as="p" variant="note">No matching entries.</Banner>}
                {rendered.length < visible.length && (
                  <div className="flex justify-center py-2">
                    <Button onClick={() => setShowAll(true)}>
                      Show older entries ({visible.length - rendered.length} hidden)
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}
          {notice && (
            <p
              className="mt-2 block text-body-sm font-normal leading-relaxed text-muted [overflow-wrap:anywhere]"
              role="status"
            >
              {notice}
            </p>
          )}
          <ActionBar className="gap-2.5 [&_details[open]]:w-full [&_details]:text-body-sm [&_details]:text-muted">
            <Button onClick={() => void refresh()} disabled={loading}>
              <Icon name="refresh" size={16} />
              Refresh
            </Button>
            <Button
              onClick={() => void copyLog()}
              disabled={loading || !entries.length}
            >
              {copied ? "Copied" : "Copy log"}
            </Button>
            <details>
              <summary>More actions</summary>
              <ActionGroup className="mt-2.5">
                <Button
                  onClick={() => void copyLogDir()}
                  disabled={loading}
                >
                  <Icon name="clipboard" size={16} />
                  {copiedDir ? "Copied" : "Copy log folder"}
                </Button>
                <Button
                  onClick={() => void openLogDir()}
                  disabled={loading}
                >
                  <Icon name="folder" size={16} />
                  Open log folder
                </Button>
                <Button
                  onClick={() => void clear()}
                  disabled={loading || !entries.length}
                >
                  <Icon name="trash" size={16} />
                  Clear log
                </Button>
              </ActionGroup>
            </details>
          </ActionBar>
        </>
      )}
    </section>
  );
}
