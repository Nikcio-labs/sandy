import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { TemplateCredential } from "../../../domain/templates";
import {
  SERVICE_SECRET_TYPE,
  readSecrets,
  setSecret,
  type SecretList,
  type SecretRecord,
} from "../../../domain/secrets";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import Icon from "../../../common/components/Icon";
import { SecretField } from "../../../common/components/SecretInput";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";
import { validateWith } from "../../../common/lib/validation";
import "./LaunchSecretsStep.css";

export type LaunchSecretScope = "sandbox" | "global";

export interface LaunchSecretDraft {
  value: string;
  scope: LaunchSecretScope;
}

export type LaunchSecretDrafts = Record<string, LaunchSecretDraft>;

type SecretsLoadState =
  | { status: "loading" }
  | { status: "ready"; list: SecretList }
  | { status: "failed"; error: string };

interface ResolvedSecretItem {
  credential: TemplateCredential;
  sandboxSecret: SecretRecord | null;
  globalSecret: SecretRecord | null;
  shadowed: boolean;
  status: "required-missing" | "optional-missing" | "global" | "sandbox" | "template-yaml";
}

function secretValueError(value: string): string | null {
  if (/[\r\n]/.test(value)) {
    return "Secret values cannot contain line breaks.";
  }
  return null;
}

/** Format a CLI masked preview cleanly without double-wrapping `(stored)`. */
function formatPreview(preview: string): string {
  const trimmed = preview.trim();
  if (!trimmed || trimmed === "(stored)") return "";
  return ` (${trimmed})`;
}

/** Returns the first validation error across any non-empty draft values. */
export function launchSecretDraftError(drafts: LaunchSecretDrafts): string | null {
  for (const [service, draft] of Object.entries(drafts)) {
    if (!draft.value.trim()) continue;
    const error = secretValueError(draft.value);
    if (error) return `${service}: ${error}`;
  }
  return null;
}

/** Count of staged secrets that have a non-empty value ready to store before launch. */
export function stagedSecretCount(drafts: LaunchSecretDrafts): number {
  return Object.values(drafts).filter((draft) => draft.value.trim().length > 0).length;
}

/** Store every non-empty staged secret via `sbx secret set` before launching the sandbox. Calls `onSaved` after each successful write so a partial failure clears values already stored while keeping unsaved inputs for retry. */
export async function saveLaunchSecrets(
  sandboxName: string,
  drafts: LaunchSecretDrafts,
  onSaved?: (service: string) => void,
): Promise<string[]> {
  const entries = Object.entries(drafts).filter(([, draft]) => draft.value.trim().length > 0);
  const saved: string[] = [];
  for (const [service, draft] of entries) {
    const trimmed = draft.value.trim();
    const validation = secretValueError(trimmed);
    if (validation) {
      throw new Error(`Could not save secret ${service}: ${validation}`);
    }
    const scope = draft.scope === "global" ? "global" : sandboxName;
    try {
      await withActionTimeout(
        ACTION_TIMEOUT_MS,
        `Saving secret ${service} did not finish in time. Try again.`,
        () => setSecret(SERVICE_SECRET_TYPE, scope, service, trimmed),
      );
      saved.push(service);
      onSaved?.(service);
    } catch (failure) {
      throw new Error(`Could not save secret ${service}: ${actionErrorMessage(failure)}`);
    }
  }
  return saved;
}

export function LaunchSecretsStep({
  sandboxName,
  credentials,
  drafts,
  disabled = false,
  refreshToken = 0,
  onDraftChange,
  onDraftClear,
}: {
  sandboxName: string;
  credentials: readonly TemplateCredential[];
  drafts: LaunchSecretDrafts;
  disabled?: boolean;
  /** Bump to force a fresh `sbx secret ls` read (e.g. after storing secrets). */
  refreshToken?: number;
  onDraftChange: (service: string, draft: LaunchSecretDraft) => void;
  onDraftClear: (service: string) => void;
}) {
  const id = useId();
  const mounted = useMountedRef();
  const [loadState, setLoadState] = useState<SecretsLoadState>({ status: "loading" });
  const [reloadAttempt, setReloadAttempt] = useState(0);
  // Rows explicitly opened by the user (for optional setup, sandbox override, or rotation).
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const pendingFocus = useRef<string | null>(null);
  const autoFocused = useRef(false);

  const loadSecrets = useCallback(async () => {
    setLoadState({ status: "loading" });
    try {
      const list = await withActionTimeout(
        ACTION_TIMEOUT_MS,
        "Could not check stored secrets in time.",
        () => readSecrets(),
      );
      if (!mounted.current) return;
      setLoadState({ status: "ready", list });
    } catch (failure) {
      if (!mounted.current) return;
      setLoadState({ status: "failed", error: actionErrorMessage(failure) });
    }
  }, [mounted]);

  useEffect(() => {
    void loadSecrets();
  }, [loadSecrets, reloadAttempt, refreshToken]);

  const items = useMemo<ResolvedSecretItem[]>(() => {
    const serviceSecrets =
      loadState.status === "ready"
        ? loadState.list.secrets.filter((secret) => secret.type === SERVICE_SECRET_TYPE)
        : [];
    const shadowedSet = new Set(
      loadState.status === "ready" ? loadState.list.shadowedServices : [],
    );

    return credentials.map((credential) => {
      const sandboxSecret =
        serviceSecrets.find(
          (secret) => secret.scopeKind === "sandbox" && secret.scope === sandboxName && secret.name === credential.service,
        ) ?? null;
      const globalSecret =
        serviceSecrets.find(
          (secret) => secret.scopeKind === "global" && secret.name === credential.service,
        ) ?? null;
      const shadowed = shadowedSet.has(credential.service);

      let status: ResolvedSecretItem["status"];
      if (credential.definedInTemplate) {
        status = "template-yaml";
      } else if (sandboxSecret) {
        status = "sandbox";
      } else if (globalSecret) {
        status = "global";
      } else if (credential.required) {
        status = "required-missing";
      } else {
        status = "optional-missing";
      }

      return { credential, sandboxSecret, globalSecret, shadowed, status };
    });
  }, [credentials, loadState, sandboxName]);

  const requiredMissing = useMemo(
    () => items.filter((item) => item.status === "required-missing"),
    [items],
  );
  const readyItems = useMemo(
    () =>
      items.filter(
        (item) =>
          item.status === "sandbox" ||
          item.status === "global" ||
          item.status === "template-yaml",
      ),
    [items],
  );
  const optionalMissing = useMemo(
    () => items.filter((item) => item.status === "optional-missing"),
    [items],
  );

  // Land focus on the first missing required secret once stored secrets load, and stay out of optional or already-configured rows so focus only hits what actually needs input.
  useEffect(() => {
    if (loadState.status === "loading" || autoFocused.current) return;
    autoFocused.current = true;
    const firstRequired = requiredMissing[0]?.credential.service;
    if (firstRequired) {
      inputRefs.current[firstRequired]?.focus();
    }
  }, [loadState.status, requiredMissing]);

  // Focus in a layout effect after the editor renders; animation frames are paused in background tabs and can leave focus on the pane heading.
  useLayoutEffect(() => {
    const service = pendingFocus.current;
    if (!service || !expanded[service]) return;
    pendingFocus.current = null;
    inputRefs.current[service]?.focus();
  }, [expanded]);

  const openEditor = (service: string, defaultScope: LaunchSecretScope) => {
    pendingFocus.current = service;
    setExpanded((previous) => ({ ...previous, [service]: true }));
    if (!drafts[service]) {
      onDraftChange(service, { value: "", scope: defaultScope });
    }
  };

  const closeEditor = (service: string) => {
    setExpanded((previous) => ({ ...previous, [service]: false }));
    onDraftClear(service);
  };

  const hasUnfilledRequired = requiredMissing.some(
    (item) => !(drafts[item.credential.service]?.value.trim()),
  );
  const hasOptionalDraft = optionalMissing.some(
    (item) =>
      Boolean(expanded[item.credential.service]) ||
      Boolean(drafts[item.credential.service]?.value.trim()),
  );
  // Collapse secondary optional credentials when required secrets need attention or when ready secrets exist alongside many optional ones (e.g. multi-provider workloads like opencode or docker-agent).
  const collapseOptional =
    optionalMissing.length > 0 &&
    !hasOptionalDraft &&
    (requiredMissing.length > 0 || (readyItems.length > 0 && optionalMissing.length >= 3));

  const renderCard = (item: ResolvedSecretItem) => {
    const { credential, sandboxSecret, globalSecret, shadowed, status } = item;
    const service = credential.service;
    const draft = drafts[service];
    const hasDraftValue = Boolean(draft?.value.trim());
    const isRequiredMissing = status === "required-missing";
    const isEditorOpen = isRequiredMissing || Boolean(expanded[service]) || hasDraftValue;
    const activeScope: LaunchSecretScope = draft?.scope ?? "sandbox";
    const title = credential.label || service;
    const showServiceCode = Boolean(credential.label && credential.label.toLowerCase() !== service.toLowerCase());
    const sourceText = credential.sources.length ? credential.sources.join(", ") : null;

    return (
      <article
        key={service}
        className={`launch-secret-card ${isRequiredMissing && !hasDraftValue ? "needs-attention" : ""} ${
          isEditorOpen ? "editing" : ""
        }`.trim()}
      >
        <div className="launch-secret-head">
          <div className="launch-secret-title-wrap">
            <div className="launch-secret-title-row">
              <strong className="launch-secret-title">{title}</strong>
              {showServiceCode && <code className="launch-secret-code">{service}</code>}
              {status === "required-missing" && !hasDraftValue && (
                <span className="badge danger">Required</span>
              )}
              {status === "required-missing" && hasDraftValue && (
                <span className="badge green">Will save on launch</span>
              )}
              {status === "optional-missing" && !hasDraftValue && (
                <span className="badge">Optional</span>
              )}
              {status === "optional-missing" && hasDraftValue && (
                <span className="badge green">Will save on launch</span>
              )}
              {status === "sandbox" && (
                <span className="badge green">
                  <Icon name="box" size={12} /> This sandbox
                </span>
              )}
              {status === "global" && (
                <span className="badge green">
                  <Icon name="globe" size={12} /> Global
                </span>
              )}
              {status === "template-yaml" && <span className="badge accent">Template YAML</span>}
            </div>
            {credential.description && (
              <p className="help launch-secret-desc">{credential.description}</p>
            )}
            <div className="launch-secret-meta">
              {status === "sandbox" && sandboxSecret && (
                <span className="launch-secret-status">
                  Already set for <code>{sandboxName}</code>
                  {formatPreview(sandboxSecret.preview)}
                  {globalSecret ? " · overrides global secret" : ""}
                </span>
              )}
              {status === "global" && globalSecret && (
                <span className="launch-secret-status">
                  Using global secret{formatPreview(globalSecret.preview)} — available to{" "}
                  <code>{sandboxName}</code> automatically
                </span>
              )}
              {status === "template-yaml" && (
                <span className="launch-secret-status">
                  Provisioned by this template’s environment file
                </span>
              )}
              {shadowed && (
                <span className="launch-secret-status">
                  Shadowed: another stored credential takes precedence
                </span>
              )}
              {(sourceText || credential.envVar) && (
                <span className="launch-secret-origin">
                  {sourceText && <>From {sourceText}</>}
                  {sourceText && credential.envVar && " · "}
                  {credential.envVar && <code>{credential.envVar}</code>}
                  {credential.supportsOauth && " · also supports OAuth"}
                </span>
              )}
            </div>
          </div>

          {!isEditorOpen && status !== "template-yaml" && (
            <div className="launch-secret-actions">
              {status === "optional-missing" && (
                <button
                  type="button"
                  className="btn small"
                  disabled={disabled}
                  onClick={() => openEditor(service, "sandbox")}
                >
                  <Icon name="key" size={14} /> Set value
                </button>
              )}
              {status === "global" && (
                <button
                  type="button"
                  className="btn small"
                  disabled={disabled}
                  onClick={() => openEditor(service, "sandbox")}
                >
                  Set for this sandbox
                </button>
              )}
              {status === "sandbox" && (
                <button
                  type="button"
                  className="btn small"
                  disabled={disabled}
                  onClick={() => openEditor(service, "sandbox")}
                >
                  Rotate
                </button>
              )}
            </div>
          )}
        </div>

        {isEditorOpen && status !== "template-yaml" && (
          <div className="launch-secret-editor">
            {status === "sandbox" && (
              <p className="help launch-secret-caution">
                A secret is already stored for <code>{sandboxName}</code>. Only enter a new value
                if you want to rotate it.
              </p>
            )}
            {status === "global" && (
              <p className="help launch-secret-caution">
                {activeScope === "sandbox" ? (
                  <>
                    Sets a dedicated value for <code>{sandboxName}</code> without changing your
                    global secret.
                  </>
                ) : (
                  <>Replaces the existing global secret used by all sandboxes.</>
                )}
              </p>
            )}

            <SecretField
              id={`${id}-secret-${service}`}
              inputRef={(node) => {
                inputRefs.current[service] = node;
              }}
              label={
                status === "sandbox"
                  ? `New value for ${service}`
                  : status === "global" && activeScope === "global"
                    ? `New global value for ${service}`
                    : `Value for ${service}`
              }
              placeholder={
                status === "sandbox"
                  ? "Enter a new value to rotate, or cancel to keep current"
                  : `Paste ${service} secret`
              }
              autoComplete="off"
              disabled={disabled}
              value={draft?.value ?? ""}
              validate={validateWith(secretValueError)}
              onChange={(event) =>
                onDraftChange(service, {
                  value: event.target.value,
                  scope: activeScope,
                })
              }
            />

            <div className="launch-secret-editor-footer">
              {status !== "sandbox" ? (
                <fieldset
                  className="launch-secret-scope"
                  disabled={disabled}
                  aria-label={`Scope for ${service}`}
                >
                  <legend className="sr-only">Secret scope for {service}</legend>
                  <label className={activeScope === "sandbox" ? "active" : undefined}>
                    <input
                      type="radio"
                      name={`${id}-scope-${service}`}
                      checked={activeScope === "sandbox"}
                      onChange={() =>
                        onDraftChange(service, {
                          value: draft?.value ?? "",
                          scope: "sandbox",
                        })
                      }
                    />
                    <Icon name="box" size={13} />
                    <span>This sandbox ({sandboxName})</span>
                  </label>
                  <label className={activeScope === "global" ? "active" : undefined}>
                    <input
                      type="radio"
                      name={`${id}-scope-${service}`}
                      checked={activeScope === "global"}
                      onChange={() =>
                        onDraftChange(service, {
                          value: draft?.value ?? "",
                          scope: "global",
                        })
                      }
                    />
                    <Icon name="globe" size={13} />
                    <span>{status === "global" ? "Rotate global" : "Global (all sandboxes)"}</span>
                  </label>
                </fieldset>
              ) : (
                <span className="help launch-secret-scope-fixed">
                  Scoped to <code>{sandboxName}</code>
                </span>
              )}

              {!isRequiredMissing && (
                <button
                  type="button"
                  className="btn small"
                  disabled={disabled}
                  onClick={() => closeEditor(service)}
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="launch-secrets">
      <div className="launch-secrets-toolbar">
        <p className="help launch-secrets-intro">
          Stored secrets stay write-only on this computer and are injected by the proxy — never
          saved in your template.
        </p>
        <button
          type="button"
          className="btn small"
          disabled={disabled || loadState.status === "loading"}
          onClick={() => setReloadAttempt((attempt) => attempt + 1)}
        >
          <Icon name="refresh" size={14} /> Refresh
        </button>
      </div>

      {loadState.status === "loading" && (
        <p className="statusline" role="status">
          <span className="spinner" /> Checking stored secrets for {sandboxName}…
        </p>
      )}

      {loadState.status === "failed" && (
        <ErrorBanner
          title="Couldn’t check existing secrets."
          actionLabel="Try again"
          disabled={disabled}
          onAction={() => setReloadAttempt((attempt) => attempt + 1)}
        >
          <p>{loadState.error}</p>
          <span>You can still set values below or launch without checking stored secrets.</span>
        </ErrorBanner>
      )}

      {loadState.status !== "loading" && (
        <>
          {requiredMissing.length > 0 && (
            <section className="launch-secrets-group" aria-labelledby={`${id}-required-head`}>
              <div className="launch-secrets-group-head">
                <h2 id={`${id}-required-head`}>Required secrets</h2>
                <span className="badge danger">{requiredMissing.length}</span>
              </div>
              <div className="launch-secrets-list">{requiredMissing.map(renderCard)}</div>
              {hasUnfilledRequired && (
                <p className="help launch-secrets-warning" role="status">
                  Required secrets left blank may cause the sandbox or mixin to fail authentication
                  when it starts.
                </p>
              )}
            </section>
          )}

          {readyItems.length > 0 && (
            <section className="launch-secrets-group" aria-labelledby={`${id}-ready-head`}>
              <div className="launch-secrets-group-head">
                <h2 id={`${id}-ready-head`}>Already configured</h2>
                <span className="badge green">{readyItems.length}</span>
              </div>
              <p className="help launch-secrets-group-note">
                These secrets are already available for <code>{sandboxName}</code>. You don’t need
                to change them unless you want a sandbox-specific override or to rotate a value.
              </p>
              <div className="launch-secrets-list">{readyItems.map(renderCard)}</div>
            </section>
          )}

          {optionalMissing.length > 0 &&
            (collapseOptional ? (
              <details className="launch-secrets-more">
                <summary>
                  {readyItems.length > 0 ? "Other optional secrets" : "Optional secrets"}{" "}
                  <span className="badge">{optionalMissing.length}</span>
                </summary>
                <div className="launch-secrets-list">{optionalMissing.map(renderCard)}</div>
              </details>
            ) : (
              <section className="launch-secrets-group" aria-labelledby={`${id}-optional-head`}>
                <div className="launch-secrets-group-head">
                  <h2 id={`${id}-optional-head`}>Optional secrets</h2>
                  <span className="badge">{optionalMissing.length}</span>
                </div>
                <div className="launch-secrets-list">{optionalMissing.map(renderCard)}</div>
              </section>
            ))}
        </>
      )}
    </div>
  );
}
