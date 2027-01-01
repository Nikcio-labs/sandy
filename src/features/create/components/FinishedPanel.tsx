import { useMemo } from "react";
import { Button } from "../../../common/components/Button";
import { Spinner } from "../../../common/components/Progress";
import type { SavedTemplate } from "../../../domain/templates";
import Icon from "../../../common/components/Icon";
import { LaunchConsole } from "../../../common/components/LaunchConsole";
import { ActionBar, HelpText, SectionHeader } from "../../../common/components/ActionBar";
import { cn } from "../../../common/lib/cn";

export function FinishedPanel({
  saved,
  launched,
  launchLines,
  launchSummary,
  busy,
  error,
  copyNotice,
  onBeginLaunch,
  onRetryLaunch,
  onConfigureSecrets,
  onCopy,
  onTemplates,
  onClose,
  onLaunched,
}: {
  saved: SavedTemplate;
  launched: boolean;
  launchLines: readonly string[];
  launchSummary?: string | null;
  busy: boolean;
  error: string | null;
  copyNotice: string;
  onBeginLaunch: () => void;
  onRetryLaunch: () => void;
  onConfigureSecrets?: () => void;
  onCopy: () => void;
  onTemplates?: () => void;
  onClose: () => void;
  onLaunched?: (sandbox: string) => void;
}) {
  // The backend's summary is authoritative about creating versus resuming, so it trails the streamed CLI output as the final line.
  const lines = useMemo(
    () => (launchSummary ? [...launchLines, launchSummary] : launchLines),
    [launchLines, launchSummary],
  );
  const attempted = launched || busy || error !== null || lines.length > 0;

  return (
    <div
      className={cn(
        "panel catalog-panel catalog-finished",
        attempted &&
          "catalog-finished-launch [&>.actionbar]:mt-0 [&>.actionbar]:shrink-0 [&>.launch-console]:mb-[var(--wizard-pad-y)] [&>.launch-console]:mt-0 [&>.launch-console]:flex [&>.launch-console]:flex-[1_1_0] [&>.launch-console]:flex-col [&>.launch-console_.console]:m-0 [&>.launch-console_.console]:min-h-0 [&>.launch-console_.console]:max-h-none [&>.launch-console_.console]:flex-[1_1_0] [@media(max-height:420px)]:[&>.launch-console]:min-h-[180px] [@media(min-height:421px)]:[&>.launch-console]:min-h-0",
      )}
    >
      {attempted ? (
        <LaunchConsole
          phase={null}
          lines={lines}
          emptyText={busy ? "Waiting for sbx output…" : "The CLI reported no console output."}
        />
      ) : (
        <>
          {copyNotice && (
            <HelpText role="status">
              {copyNotice}
            </HelpText>
          )}
          <HelpText>
            {saved.name} · {saved.agent} ·{" "}
            {saved.workspace
              ? `${saved.workspace}${saved.workspaceClone ? " (clone mode)" : ""}${
                  saved.additionalWorkspaces.length
                    ? ` (+${saved.additionalWorkspaces.length} additional)`
                    : ""
                }`
              : saved.additionalWorkspaces.length
                ? `${saved.additionalWorkspaces.length} additional ${
                    saved.additionalWorkspaces.length === 1 ? "workspace" : "workspaces"
                  }`
                : "No host workspace"}
          </HelpText>
          {!!saved.mcpServers?.length && (
            <HelpText>MCP servers: {saved.mcpServers.join(", ")}</HelpText>
          )}
          <HelpText>
            <code>{saved.path}</code>
          </HelpText>
          <details className="catalog-yaml-details mb-md mt-sm open:[&_summary]:mb-2 [&_summary]:cursor-pointer [&_summary]:text-body-sm [&_summary]:font-[550] [&_summary]:text-muted">
            <summary>Show saved YAML</summary>
            <SectionHeader>
              <h2>Kit format v{saved.kitVersion}</h2>
              <Button disabled={busy} onClick={onCopy}>
                <Icon name="clipboard" size={16} /> Copy YAML
              </Button>
            </SectionHeader>
            <pre
              className="max-h-[430px] whitespace-pre-wrap p-[18px] text-body-sm leading-[1.8] [overflow-wrap:anywhere] [tab-size:2]"
              aria-label="Saved template YAML"
              tabIndex={0}
            >
              <code>{saved.content}</code>
            </pre>
          </details>
        </>
      )}
      <ActionBar>
        {!launched && error && onConfigureSecrets && (
          <Button disabled={busy} onClick={onConfigureSecrets}>
            <Icon name="key" size={15} /> Configure secrets
          </Button>
        )}
        {!launched && (
          <Button
            variant="primary"
            disabled={busy}
            onClick={attempted ? onRetryLaunch : onBeginLaunch}
          >
            {busy ? (
              <>
                <Spinner /> Launching…
              </>
            ) : error ? (
              "Retry launch"
            ) : (
              "Launch sandbox"
            )}
          </Button>
        )}
        {onTemplates && (
          <Button
            variant={launched && !onLaunched ? "primary" : "standard"}
            disabled={busy}
            onClick={onTemplates}
          >
            View saved templates
          </Button>
        )}
        {launched && onLaunched && (
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => onLaunched(saved.name)}
          >
            View sandbox
          </Button>
        )}
        <Button disabled={busy} onClick={onClose}>
          Done
        </Button>
      </ActionBar>
    </div>
  );
}
