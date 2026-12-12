import { useRef, useState } from "react";
import type { McpServer } from "../../../domain/mcp";
import {
  authorizeMcpServer,
  loadMcpServer,
  unloadMcpServer,
} from "../../../domain/mcp";
import type { SandboxInfo } from "../../../domain/sandbox";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { Pane } from "../../../common/components/Pane";
import type { ToastNotice } from "../../../common/components/Toast";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";
import { stateKind } from "../../../common/lib/sandboxState";
import { useServerSandboxes } from "../hooks/useServerSandboxes";
import {
  kindLabel,
  serverKind,
  serverSupportsAuthorization,
  statusLabel,
  statusTone,
} from "../labels";
import { MCP_AUTHORIZATION_TIMEOUT_MS } from "../timeouts";

type BusyAction = "authorize" | "load" | "unload";

const FAILURE_TITLES: Record<BusyAction, string> = {
  authorize: "Couldn’t sign in.",
  load: "Couldn’t add this server.",
  unload: "Couldn’t remove this server.",
};

const attachmentState = (state: string) => {
  switch (stateKind(state)) {
    case "running":
      return "Running";
    case "stopped":
      return "Stopped";
    case "inactive":
      return "Not active";
  }
};

/**
 * One MCP server's detail pane: sign-in, using it in a running sandbox, and
 * removal. The host configuration itself stays untouched by add and remove;
 * those actions only change the selected running sandbox.
 */
export function McpServerPane({
  server,
  sandboxes,
  sandboxesError,
  sandboxesLoading,
  onBack,
  onRefreshSandboxes,
  onChanged,
  onNotice,
  onRemove,
}: {
  server: McpServer;
  sandboxes: SandboxInfo[] | null;
  sandboxesError: string | null;
  sandboxesLoading: boolean;
  onBack: () => void;
  onRefreshSandboxes: () => void;
  onChanged: () => void;
  onNotice: (notice: ToastNotice) => void;
  onRemove: () => void;
}) {
  const mounted = useMountedRef();
  const actionLock = useRef(false);
  const [busy, setBusy] = useState<BusyAction | null>(null);
  const [failure, setFailure] = useState<{ title: string; message: string } | null>(null);
  const [chosenSandbox, setChosenSandbox] = useState("");
  const attachments = useServerSandboxes(server.name);

  const kind = serverKind(server);
  const supportsAuthorization = serverSupportsAuthorization(server);
  const needsSignIn = supportsAuthorization && statusTone(server.status) !== "ok";
  const running = (sandboxes ?? []).filter((sandbox) => stateKind(sandbox.state) === "running");
  // A refreshed list may drop the chosen sandbox; the first running one takes
  // its place without an effect that would lag a render behind.
  const sandboxName = running.some((sandbox) => sandbox.name === chosenSandbox)
    ? chosenSandbox
    : (running[0]?.name ?? "");
  // Null while the usage list is still unknown, so the buttons stay available
  // instead of guessing that the server is not in the selected sandbox.
  const selectedAttached = attachments.value
    ? attachments.value.sandboxes.some((sandbox) => sandbox.name === sandboxName)
    : null;

  const run = async (
    action: BusyAction,
    timeoutMs: number,
    timeoutMessage: string,
    call: () => Promise<void>,
    success: string,
  ) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(action);
    setFailure(null);
    try {
      await withActionTimeout(timeoutMs, timeoutMessage, call);
      if (!mounted.current) return;
      onNotice({ kind: "success", text: success });
      onChanged();
      void attachments.refresh();
    } catch (actionFailure) {
      if (!mounted.current) return;
      setFailure({
        title: FAILURE_TITLES[action],
        message: actionErrorMessage(actionFailure),
      });
    } finally {
      actionLock.current = false;
      if (mounted.current) setBusy(null);
    }
  };

  const authorize = () =>
    run(
      "authorize",
      MCP_AUTHORIZATION_TIMEOUT_MS,
      `Sign-in for ${server.name} didn’t finish. Finish it in your browser, then try again.`,
      () => authorizeMcpServer(server.name),
      `Signed in to ${server.name}.`,
    );

  const useInSandbox = () => {
    if (!sandboxName) return;
    void run(
      "load",
      ACTION_TIMEOUT_MS,
      `Adding ${server.name} to ${sandboxName} didn’t finish. Try again.`,
      () => loadMcpServer(server.name, sandboxName),
      `Added ${server.name} to ${sandboxName}.`,
    );
  };

  const stopUsing = () => {
    if (!sandboxName) return;
    void run(
      "unload",
      ACTION_TIMEOUT_MS,
      `Removing ${server.name} from ${sandboxName} didn’t finish. Try again.`,
      () => unloadMcpServer(server.name, sandboxName),
      `Removed ${server.name} from ${sandboxName}.`,
    );
  };

  return (
    <Pane
      label={server.name}
      onBack={onBack}
      actions={
        <>
          {needsSignIn && (
            <button
              type="button"
              className="btn"
              disabled={busy !== null}
              onClick={() => void authorize()}
            >
              {busy === "authorize" ? (
                <>
                  <span className="spinner" /> Signing in…
                </>
              ) : (
                <>
                  <Icon name="shield" size={16} /> Sign in
                </>
              )}
            </button>
          )}
          <button
            type="button"
            className="btn danger"
            disabled={busy !== null}
            onClick={onRemove}
          >
            <Icon name="trash" size={14} /> Remove server
          </button>
        </>
      }
    >
      <div className="mcp-meta">
        <span className={`mcp-status ${statusTone(server.status)}`}>
          <span className="dot" aria-hidden="true" />
          {statusLabel(server.status)}
        </span>
        <span className="badge">{kindLabel(kind)}</span>
      </div>

      {failure && (
        <div className="mcp-panebanner">
          <ErrorBanner title={failure.title}>
            <p>{failure.message}</p>
          </ErrorBanner>
        </div>
      )}

      <section
        className="mcp-section"
        aria-labelledby="mcp-used-title"
        aria-busy={attachments.loading}
      >
        <div className="sectionhead">
          <h3 id="mcp-used-title">Sandboxes</h3>
          <button
            type="button"
            className="iconbtn"
            aria-label="Refresh sandboxes"
            title="Refresh sandboxes"
            disabled={attachments.loading || busy !== null}
            onClick={() => void attachments.refresh()}
          >
            <Icon name="refresh" size={15} />
          </button>
        </div>
        {attachments.error && (
          <ErrorBanner
            title="Couldn’t check sandboxes."
            actionLabel="Try again"
            disabled={attachments.loading || busy !== null}
            onAction={() => void attachments.refresh()}
          >
            <p>{attachments.error}</p>
            {attachments.value && <p>Showing the last check.</p>}
          </ErrorBanner>
        )}
        {attachments.loading && !attachments.value && !attachments.error && (
          <p className="statusline" role="status">
            <span className="spinner" /> Checking sandboxes…
          </p>
        )}
        {attachments.value && (
          <>
            {attachments.value.sandboxes.length === 0 ? (
              <p className="help">
                {attachments.value.unchecked > 0
                  ? "Not used in any sandbox that could be checked."
                  : "Not used in any sandbox."}
              </p>
            ) : (
              <ul className="mcp-attached" aria-label="Sandboxes using this server">
                {attachments.value.sandboxes.map((sandbox) => (
                  <li key={sandbox.name} data-mcp-attached={sandbox.name}>
                    <Icon name="box" size={15} />
                    <span>{sandbox.name}</span>
                    <span className="badge">{attachmentState(sandbox.state)}</span>
                  </li>
                ))}
              </ul>
            )}
            {attachments.value.unchecked > 0 && (
              <p className="help">
                Couldn’t check {attachments.value.unchecked} sandbox
                {attachments.value.unchecked === 1 ? "" : "es"}.
              </p>
            )}
          </>
        )}

        {sandboxesLoading && (
          <p className="statusline" role="status">
            <span className="spinner" /> Checking sandboxes…
          </p>
        )}
        {sandboxesError && (
          <ErrorBanner
            title="Couldn’t read running sandboxes."
            actionLabel="Try again"
            disabled={busy !== null}
            onAction={onRefreshSandboxes}
          >
            <p>{sandboxesError}</p>
          </ErrorBanner>
        )}
        {sandboxes !== null && running.length === 0 && (
          <p className="help">Start a sandbox to use this server.</p>
        )}
        {running.length > 0 && (
          <div className="mcp-loadrow">
            <div className="field">
              <label htmlFor="mcp-sandbox-select">Sandbox</label>
              <select
                id="mcp-sandbox-select"
                value={sandboxName}
                disabled={busy !== null}
                onChange={(event) => setChosenSandbox(event.target.value)}
              >
                {running.map((sandbox) => (
                  <option key={sandbox.name} value={sandbox.name}>
                    {sandbox.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="actions">
              <button
                type="button"
                className="btn primary"
                disabled={busy !== null || !sandboxName || needsSignIn || selectedAttached === true}
                onClick={useInSandbox}
              >
                {busy === "load" ? (
                  <>
                    <span className="spinner" /> Adding…
                  </>
                ) : (
                  <>
                    <Icon name="plus" size={16} /> Use in sandbox
                  </>
                )}
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy !== null || !sandboxName || selectedAttached === false}
                onClick={stopUsing}
              >
                {busy === "unload" ? (
                  <>
                    <span className="spinner" /> Removing…
                  </>
                ) : (
                  <>
                    <Icon name="stop" size={16} /> Stop using
                  </>
                )}
              </button>
            </div>
            {needsSignIn && <p className="help">Sign in first.</p>}
            {!needsSignIn && selectedAttached === true && (
              <p className="help">Already in this sandbox.</p>
            )}
          </div>
        )}
      </section>
    </Pane>
  );
}
