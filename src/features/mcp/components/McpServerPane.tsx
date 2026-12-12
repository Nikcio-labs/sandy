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
  serverSupportsAuthorization,
  statusLabel,
  statusTone,
  transportLabel,
  trustCopy,
  serverKind,
} from "../labels";
import { MCP_AUTHORIZATION_TIMEOUT_MS } from "../timeouts";

type BusyAction = "authorize" | "load" | "unload";

const FAILURE_TITLES: Record<BusyAction, string> = {
  authorize: "Couldn’t authorize this server.",
  load: "Couldn’t load this server into the sandbox.",
  unload: "Couldn’t unload this server from the sandbox.",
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
 * One MCP server's detail pane: authorization, loading into a running
 * sandbox, and removal. The host configuration itself stays untouched by
 * load and unload; those actions only change the selected running sandbox.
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
  const copy = trustCopy(kind);
  const running = (sandboxes ?? []).filter((sandbox) => stateKind(sandbox.state) === "running");
  // A refreshed list may drop the chosen sandbox; the first running one takes
  // its place without an effect that would lag a render behind.
  const sandboxName = running.some((sandbox) => sandbox.name === chosenSandbox)
    ? chosenSandbox
    : (running[0]?.name ?? "");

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
      `Authorization for ${server.name} did not finish. Finish it in your browser, then try again.`,
      () => authorizeMcpServer(server.name),
      `Authorization finished for ${server.name}.`,
    );

  const load = () => {
    if (!sandboxName) return;
    void run(
      "load",
      ACTION_TIMEOUT_MS,
      `Loading ${server.name} into ${sandboxName} did not finish. Try again.`,
      () => loadMcpServer(server.name, sandboxName),
      `Loaded ${server.name} into ${sandboxName}.`,
    );
  };

  const unload = () => {
    if (!sandboxName) return;
    void run(
      "unload",
      ACTION_TIMEOUT_MS,
      `Unloading ${server.name} from ${sandboxName} did not finish. Try again.`,
      () => unloadMcpServer(server.name, sandboxName),
      `Unloaded ${server.name} from ${sandboxName}.`,
    );
  };

  const supportsAuthorization = serverSupportsAuthorization(server);

  return (
    <Pane label={server.name} onBack={onBack}>
      <p className="paneintro">
        This server is registered with the <code>sbx</code> CLI on this computer. Load it into a
        running sandbox to make its tools available there.
      </p>
      <dl className="details mcp-facts">
        <dt>Type</dt>
        <dd>{transportLabel(server.transport)}</dd>
        <dt>Status</dt>
        <dd>
          <span className={`mcp-status ${statusTone(server.status)}`}>
            <span className="dot" aria-hidden="true" />
            {statusLabel(server.status)}
          </span>
        </dd>
        <dt>Location</dt>
        <dd>This computer</dd>
      </dl>

      <section className="mcp-section" aria-labelledby="mcp-attached-title" aria-busy={attachments.loading}>
        <div className="sectionhead">
          <div>
            <h3 id="mcp-attached-title">Attached to</h3>
            <p className="help intro">
              Sandboxes whose gateway currently has this registration loaded. Attachments are
              saved with each sandbox, including while it is stopped.
            </p>
          </div>
          <button
            type="button"
            className="iconbtn"
            aria-label="Refresh attached sandboxes"
            title="Refresh attached sandboxes"
            disabled={attachments.loading || busy !== null}
            onClick={() => void attachments.refresh()}
          >
            <Icon name="refresh" size={15} />
          </button>
        </div>
        {attachments.error && (
          <ErrorBanner
            title="Couldn’t check attached sandboxes."
            actionLabel="Try again"
            disabled={attachments.loading || busy !== null}
            onAction={() => void attachments.refresh()}
          >
            <p>{attachments.error}</p>
            {attachments.value && <p>Showing the last successful check.</p>}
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
              <p className="note">
                {attachments.value.unchecked > 0
                  ? "No attachments found in the sandboxes that could be checked."
                  : "Not attached to any sandbox."}
              </p>
            ) : (
              <ul className="mcp-attached" aria-label="Sandboxes with this server">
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
              <p className="note">
                {attachments.value.sandboxes.length > 0
                  ? `Couldn’t check ${attachments.value.unchecked} other sandbox${
                      attachments.value.unchecked === 1 ? "" : "es"
                    }.`
                  : `${attachments.value.unchecked} sandbox${
                      attachments.value.unchecked === 1 ? "" : "es"
                    } could not be checked.`}
              </p>
            )}
          </>
        )}
      </section>

      {failure && (
        <div className="mcp-panebanner">
          <ErrorBanner title={failure.title}>
            <p>{failure.message}</p>
          </ErrorBanner>
        </div>
      )}

      <section className="mcp-section" aria-labelledby="mcp-authorize-title">
        <h3 id="mcp-authorize-title">Authorization</h3>
        {supportsAuthorization ? (
          <>
            <p className="help intro">
              Runs OAuth in your browser. The CLI stores the resulting token on this computer and
              reuses it for sandboxes that load this server. Authorize again if access expires.
            </p>
            <div className="actionbar">
              <button
                type="button"
                className="btn"
                disabled={busy !== null}
                onClick={() => void authorize()}
              >
                {busy === "authorize" ? (
                  <>
                    <span className="spinner" /> Authorizing…
                  </>
                ) : (
                  <>
                    <Icon name="shield" size={16} /> Authorize
                  </>
                )}
              </button>
            </div>
          </>
        ) : (
          <p className="help intro">
            Local servers start directly from their saved configuration and do not use OAuth.
          </p>
        )}
      </section>

      <section className="mcp-section" aria-labelledby="mcp-load-title">
        <h3 id="mcp-load-title">Load into a running sandbox</h3>
        <p className="help intro">
          Loading gives this server’s tools to one running sandbox right away. Unloading detaches
          it from that sandbox. Neither action changes the saved server configuration.
        </p>
        {sandboxesLoading && (
          <p className="statusline" role="status">
            <span className="spinner" /> Reading running sandboxes…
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
          <p className="note">
            No sandboxes are running. Start one from the Sandboxes page, then come back to load
            this server.
          </p>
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
                disabled={busy !== null || !sandboxName}
                onClick={load}
              >
                {busy === "load" ? (
                  <>
                    <span className="spinner" /> Loading…
                  </>
                ) : (
                  <>
                    <Icon name="plus" size={16} /> Load into sandbox
                  </>
                )}
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy !== null || !sandboxName}
                onClick={unload}
              >
                {busy === "unload" ? (
                  <>
                    <span className="spinner" /> Unloading…
                  </>
                ) : (
                  <>
                    <Icon name="stop" size={16} /> Unload from sandbox
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="mcp-section" aria-labelledby="mcp-trust-title">
        <h3 id="mcp-trust-title">Trust and cleanup</h3>
        <div className="banner mcp-trust">
          <strong>Trust implications</strong>
          <p>{copy.trust}</p>
          <strong>Cleanup implications</strong>
          <p>{copy.cleanup}</p>
        </div>
      </section>

      <section className="mcp-section mcp-remove" aria-labelledby="mcp-remove-title">
        <h3 id="mcp-remove-title">Remove from this computer</h3>
        <p className="help intro">
          Deletes the saved server configuration here. Check the cleanup note above before
          removing a server that a running sandbox is still using.
        </p>
        <div className="actionbar">
          <button
            type="button"
            className="btn danger"
            disabled={busy !== null}
            onClick={onRemove}
          >
            <Icon name="trash" size={16} /> Remove server
          </button>
        </div>
      </section>
    </Pane>
  );
}
