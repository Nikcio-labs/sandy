import { useLayoutEffect, useRef } from "react";
import type { ConnectionInfo } from "../../../domain/sandbox";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";

export type Feedback = { kind: "success" | "error"; text: string };

export function ServerInfo({
  info,
  loading,
  error,
  busy,
  onReload,
  onCopy,
}: {
  info: ConnectionInfo | null;
  loading: boolean;
  error: string | null;
  busy: boolean;
  onReload: () => void;
  onCopy: (text: string, label: string) => void;
}) {
  const section = useRef<HTMLElement>(null);
  const retryIntent = useRef(false);
  useLayoutEffect(() => {
    if (!retryIntent.current) return;
    const summary = section.current?.closest("details")?.querySelector<HTMLElement>("summary");
    const active = document.activeElement;
    if (loading) {
      if (!active || active === document.body) summary?.focus();
      return;
    }
    retryIntent.current = false;
    if (active && active !== document.body && active !== summary) return;
    const details = section.current?.closest("details");
    const copyButton = details?.open
      ? section.current?.querySelector<HTMLButtonElement>(".command button")
      : null;
    const target = error
      ? section.current?.querySelector<HTMLButtonElement>(".banner button")
      : (copyButton ?? summary);
    target?.focus();
  }, [error, info, loading]);
  return (
    <section
      ref={section}
      className="connection-server"
      aria-labelledby="connection-server-title"
      aria-busy={loading}
    >
      <h3 className="sr-only" id="connection-server-title">
        SSH server information
      </h3>
      {loading && (
        <p className="connection-loading" role="status">
          <span className="spinner" /> Reading connection information…
        </p>
      )}
      {error && (
        <ErrorBanner
          title="Couldn’t read SSH connection information."
          actionLabel="Try again"
          onAction={(trigger) => {
            retryIntent.current = !!trigger && document.activeElement === trigger;
            onReload();
          }}
          disabled={loading || busy}
        >
          <p>{error}</p>
        </ErrorBanner>
      )}
      {info && (
        <div className="command">
          <code>{info.command}</code>
          <button
            className="iconbtn"
            aria-label="Copy SSH command"
            title="Copy SSH command"
            aria-disabled={busy || undefined}
            onClick={() => {
              if (busy) return;
              onCopy(info.command, "SSH command");
            }}
          >
            <Icon name="clipboard" size={19} />
          </button>
        </div>
      )}
    </section>
  );
}
