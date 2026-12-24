import { useEffect, useRef, useState } from "react";
import type { McpServer, McpServerDetails } from "../../../domain/mcp";
import {
  authorizeMcpServer,
  inspectMcpServer,
  loadMcpServer,
  unloadMcpServer,
} from "../../../domain/mcp";
import type { SandboxInfo } from "../../../domain/sandbox";
import { Avatar } from "../../../common/components/Avatar";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { Pane } from "../../../common/components/Pane";
import { SelectField } from "../../../common/components/SelectField";
import type { ToastNotice } from "../../../common/components/Toast";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";
import { stateKind } from "../../../common/lib/sandboxState";
import { logo, matchCatalogPreset } from "../catalog";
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

export function McpServerPane({
  server,
  serverError,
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
  serverError: string | null;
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
  const [unloadingSandbox, setUnloadingSandbox] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ title: string; message: string } | null>(null);
  const [chosenSandbox, setChosenSandbox] = useState("");
  const [inspected, setInspected] = useState<{ name: string; details: McpServerDetails } | null>(
    null,
  );
  const attachments = useServerSandboxes(server.name);

  useEffect(() => {
    let active = true;
    void inspectMcpServer(server.name)
      .then((details) => {
        if (active && mounted.current) setInspected({ name: server.name, details });
      })
      .catch(() => {
        // Inspection is optional progressive enhancement for showing a catalog logo.
      });
    return () => {
      active = false;
    };
  }, [mounted, server.name]);

  const matchedPreset =
    inspected?.name === server.name ? matchCatalogPreset(inspected.details) : null;

  const kind = serverKind(server);
  const supportsAuthorization = serverSupportsAuthorization(server);
  const needsSignIn =
    supportsAuthorization &&
    /needs-auth|unauthori[sz]ed|expired|revoked|auth.required/i.test(server.status);
  const running = (sandboxes ?? []).filter((sandbox) => stateKind(sandbox.state) === "running");
  const attachedNames = new Set(
    (attachments.value?.sandboxes ?? []).map((sandbox) => sandbox.name),
  );
  const available = running.filter((sandbox) => !attachedNames.has(sandbox.name));
  // Missing or incomplete usage data cannot rule out an existing attachment, so only a complete check may offer an add.
  const usageReady =
    attachments.value !== null && !attachments.error && attachments.value.unchecked === 0;
  // A refreshed list or new attachment may drop the chosen sandbox; pick the first remaining running sandbox without an effect lagging a render behind.
  const sandboxName = available.some((sandbox) => sandbox.name === chosenSandbox)
    ? chosenSandbox
    : (available[0]?.name ?? "");

  const run = async (
    action: BusyAction,
    timeoutMs: number,
    timeoutMessage: string,
    call: () => Promise<void>,
    success: string,
    targetSandbox?: string,
  ) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(action);
    setUnloadingSandbox(action === "unload" ? (targetSandbox ?? null) : null);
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
      if (mounted.current) {
        setBusy(null);
        setUnloadingSandbox(null);
      }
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

  const addToSandbox = () => {
    if (!sandboxName || !usageReady) return;
    void run(
      "load",
      ACTION_TIMEOUT_MS,
      `Adding ${server.name} to ${sandboxName} didn’t finish. Try again.`,
      () => loadMcpServer(server.name, sandboxName),
      `Added ${server.name} to ${sandboxName}.`,
    );
  };

  const stopUsing = (targetSandbox: string) => {
    void run(
      "unload",
      ACTION_TIMEOUT_MS,
      `Removing ${server.name} from ${targetSandbox} didn’t finish. Try again.`,
      () => unloadMcpServer(server.name, targetSandbox),
      `Removed ${server.name} from ${targetSandbox}.`,
      targetSandbox,
    );
  };

  return (
    <Pane
      label={server.name}
      backLabel="MCP servers"
      onBack={onBack}
      leading={
        matchedPreset ? (
          <span className="avatar mcp-logo-tile" data-mcp-logo={matchedPreset.id}>
            <img src={logo(matchedPreset.id)} width={24} height={24} alt="" />
          </span>
        ) : (
          <Avatar name={server.name} />
        )
      }
      actions={
        <>
          {needsSignIn && (
            <button
              type="button"
              className="btn primary"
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
          <button type="button" className="btn danger" disabled={busy !== null} onClick={onRemove}>
            <Icon name="trash" size={16} /> Remove server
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
      <p className="help">
        {needsSignIn
          ? "Sign in to authorize this server before using its tools."
          : "Use this server in a running sandbox or select it when reviewing a template."}
      </p>
      {serverError && (
        <ErrorBanner
          title="Couldn’t refresh server status."
          actionLabel="Try again"
          onAction={onChanged}
        >
          <p>{serverError}</p>
        </ErrorBanner>
      )}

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
            onClick={() => {
              onRefreshSandboxes();
              void attachments.refresh();
            }}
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
                  : attachments.value.stopped > 0
                    ? "Not used in any running sandbox."
                    : "Not used in any sandbox."}
              </p>
            ) : (
              <ul className="mcp-attached" aria-label="Sandboxes using this server">
                {attachments.value.sandboxes.map((sandbox) => (
                  <li key={sandbox.name} data-mcp-attached={sandbox.name}>
                    <Icon name="box" size={15} />
                    <span className="mcp-attached-name" title={sandbox.name}>
                      {sandbox.name}
                    </span>
                    <span className="badge">{attachmentState(sandbox.state)}</span>
                    {stateKind(sandbox.state) === "running" && (
                      <button
                        type="button"
                        className="btn small mcp-attached-remove"
                        aria-label={`Stop using in ${sandbox.name}`}
                        title={`Stop using ${server.name} in ${sandbox.name}`}
                        disabled={busy !== null || attachments.loading}
                        onClick={() => stopUsing(sandbox.name)}
                      >
                        {unloadingSandbox === sandbox.name ? (
                          <>
                            <span className="spinner" aria-hidden="true" /> Removing…
                          </>
                        ) : (
                          <>
                            <Icon name="trash" size={14} /> Stop using
                          </>
                        )}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {attachments.value.stopped > 0 && (
              <p className="help mcp-checknote">
                {attachments.value.stopped} stopped sandbox
                {attachments.value.stopped === 1 ? " was" : "es were"} not checked.
              </p>
            )}
            {attachments.value.unchecked > 0 && (
              <p className="help mcp-checknote">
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
        {usageReady && running.length > 0 && available.length === 0 && !attachments.loading && (
          <p className="help mcp-checknote">Already added to every running sandbox.</p>
        )}
        {usageReady && available.length > 0 && (
          <div className="mcp-loadrow">
            <SelectField
              id="mcp-sandbox-select"
              label="Add to sandbox"
              value={sandboxName}
              disabled={busy !== null || attachments.loading}
              onChange={(event) => setChosenSandbox(event.target.value)}
            >
              {available.map((sandbox) => (
                <option key={sandbox.name} value={sandbox.name}>
                  {sandbox.name}
                </option>
              ))}
            </SelectField>
            <div className="actions">
              <button
                type="button"
                className="btn primary"
                disabled={
                  busy !== null ||
                  !sandboxName ||
                  needsSignIn ||
                  attachments.loading ||
                  !usageReady
                }
                onClick={addToSandbox}
              >
                {busy === "load" ? (
                  <>
                    <span className="spinner" /> Adding…
                  </>
                ) : (
                  <>
                    <Icon name="plus" size={16} /> Add to sandbox
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </section>
    </Pane>
  );
}
