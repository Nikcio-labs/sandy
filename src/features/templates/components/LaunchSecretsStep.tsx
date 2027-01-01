import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Badge } from "../../../common/components/Badge";
import { Button } from "../../../common/components/Button";
import { Spinner } from "../../../common/components/Progress";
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
import { HelpText, StatusLine } from "../../../common/components/ActionBar";
import { Disclosure } from "../../../common/components/Disclosure";
import { cn } from "../../../common/lib/cn";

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
        className={cn(
          "launch-secret-card flex flex-col gap-3 rounded-lg border p-[13px_15px] shadow-panel",
          isRequiredMissing && !hasDraftValue
            ? "border-brand-border bg-brand-faint"
            : "border-line bg-surface",
        )}
      >
        <div className="flex items-start justify-between gap-3.5 max-[640px]:flex-col max-[640px]:gap-2.5">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-sm">
              <strong className="text-[15px] font-[650] text-ink">{title}</strong>
              {showServiceCode && <code className="text-[12px] text-muted">{service}</code>}
              {status === "required-missing" && !hasDraftValue && (
                <Badge variant="danger">Required</Badge>
              )}
              {status === "required-missing" && hasDraftValue && (
                <Badge variant="green">Will save on launch</Badge>
              )}
              {status === "optional-missing" && !hasDraftValue && (
                <Badge>Optional</Badge>
              )}
              {status === "optional-missing" && hasDraftValue && (
                <Badge variant="green">Will save on launch</Badge>
              )}
              {status === "sandbox" && (
                <Badge variant="green">
                  <Icon name="box" size={12} /> This sandbox
                </Badge>
              )}
              {status === "global" && (
                <Badge variant="green">
                  <Icon name="globe" size={12} /> Global
                </Badge>
              )}
              {status === "template-yaml" && <Badge variant="accent">Template YAML</Badge>}
            </div>
            {credential.description && (
              <HelpText className="m-0 leading-[1.45]">{credential.description}</HelpText>
            )}
            <div className="flex flex-col gap-0.5 text-meta text-muted">
              {status === "sandbox" && sandboxSecret && (
                <span className="text-ink">
                  Already set for <code>{sandboxName}</code>
                  {formatPreview(sandboxSecret.preview)}
                  {globalSecret ? " · overrides global secret" : ""}
                </span>
              )}
              {status === "global" && globalSecret && (
                <span className="text-ink">
                  Using global secret{formatPreview(globalSecret.preview)} — available to{" "}
                  <code>{sandboxName}</code> automatically
                </span>
              )}
              {status === "template-yaml" && (
                <span className="text-ink">
                  Provisioned by this template’s environment file
                </span>
              )}
              {shadowed && (
                <span className="text-ink">
                  Shadowed: another stored credential takes precedence
                </span>
              )}
              {(sourceText || credential.envVar) && (
                <span className="text-muted">
                  {sourceText && <>From {sourceText}</>}
                  {sourceText && credential.envVar && " · "}
                  {credential.envVar && <code>{credential.envVar}</code>}
                  {credential.supportsOauth && " · also supports OAuth"}
                </span>
              )}
            </div>
          </div>

          {!isEditorOpen && status !== "template-yaml" && (
            <div className="flex shrink-0 items-center gap-2">
              {status === "optional-missing" && (
                <Button
                  size="small"
                  disabled={disabled}
                  onClick={() => openEditor(service, "sandbox")}
                >
                  <Icon name="key" size={14} /> Set value
                </Button>
              )}
              {status === "global" && (
                <Button
                  size="small"
                  disabled={disabled}
                  onClick={() => openEditor(service, "sandbox")}
                >
                  Set for this sandbox
                </Button>
              )}
              {status === "sandbox" && (
                <Button
                  size="small"
                  disabled={disabled}
                  onClick={() => openEditor(service, "sandbox")}
                >
                  Rotate
                </Button>
              )}
            </div>
          )}
        </div>

        {isEditorOpen && status !== "template-yaml" && (
          <div className="flex flex-col gap-2.5 border-t border-line pt-2.5 [&_.field]:m-0">
            {status === "sandbox" && (
              <HelpText className="m-0">
                A secret is already stored for <code>{sandboxName}</code>. Only enter a new value
                if you want to rotate it.
              </HelpText>
            )}
            {status === "global" && (
              <HelpText className="m-0">
                {activeScope === "sandbox" ? (
                  <>
                    Sets a dedicated value for <code>{sandboxName}</code> without changing your
                    global secret.
                  </>
                ) : (
                  <>Replaces the existing global secret used by all sandboxes.</>
                )}
              </HelpText>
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

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {status !== "sandbox" ? (
                <fieldset
                  className="launch-secret-scope m-0 flex min-w-0 max-w-full flex-wrap gap-2 border-0 p-0"
                  disabled={disabled}
                  aria-label={`Scope for ${service}`}
                >
                  <legend className="sr-only">Secret scope for {service}</legend>
                  <label
                    className={cn(
                      "inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-[5px] text-meta font-[550] [&_input]:m-0 [&_input]:shrink-0 [&_input]:accent-brand [&_span]:min-w-0 [&_span]:[overflow-wrap:anywhere] [&_svg]:shrink-0",
                      activeScope === "sandbox"
                        ? "border-brand bg-brand-soft text-brand-dark"
                        : "border-line-strong bg-surface text-muted",
                    )}
                  >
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
                  <label
                    className={cn(
                      "inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-[5px] text-meta font-[550] [&_input]:m-0 [&_input]:shrink-0 [&_input]:accent-brand [&_span]:min-w-0 [&_span]:[overflow-wrap:anywhere] [&_svg]:shrink-0",
                      activeScope === "global"
                        ? "border-brand bg-brand-soft text-brand-dark"
                        : "border-line-strong bg-surface text-muted",
                    )}
                  >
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
                <span className="m-0 block text-body-sm font-normal leading-relaxed text-muted [overflow-wrap:anywhere]">
                  Scoped to <code>{sandboxName}</code>
                </span>
              )}

              {!isRequiredMissing && (
                <Button
                  size="small"
                  disabled={disabled}
                  onClick={() => closeEditor(service)}
                >
                  Cancel
                </Button>
              )}
            </div>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="launch-secrets flex max-w-[760px] flex-col gap-[18px] pb-4">
      <div className="flex items-start justify-between gap-3 max-[640px]:flex-col max-[640px]:items-stretch max-[640px]:[&_.btn]:self-start">
        <HelpText className="m-0 leading-[1.5]">
          Stored secrets stay write-only on this computer and are injected by the proxy — never
          saved in your template.
        </HelpText>
        <Button
          size="small"
          disabled={disabled || loadState.status === "loading"}
          onClick={() => setReloadAttempt((attempt) => attempt + 1)}
        >
          <Icon name="refresh" size={14} /> Refresh
        </Button>
      </div>

      {loadState.status === "loading" && (
        <StatusLine>
          <Spinner /> Checking stored secrets for {sandboxName}…
        </StatusLine>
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
            <section className="flex flex-col gap-2.5" aria-labelledby={`${id}-required-head`}>
              <div className="flex items-center gap-2">
                <h2
                  id={`${id}-required-head`}
                  className="m-0 text-[16px] font-[650] tracking-normal text-ink"
                >
                  Required secrets
                </h2>
                <Badge variant="danger">{requiredMissing.length}</Badge>
              </div>
              <div className="flex flex-col gap-2.5">{requiredMissing.map(renderCard)}</div>
              {hasUnfilledRequired && (
                <HelpText className="m-0 text-brand-dark" role="status">
                  Required secrets left blank may cause the sandbox or mixin to fail authentication
                  when it starts.
                </HelpText>
              )}
            </section>
          )}

          {readyItems.length > 0 && (
            <section className="flex flex-col gap-2.5" aria-labelledby={`${id}-ready-head`}>
              <div className="flex items-center gap-2">
                <h2
                  id={`${id}-ready-head`}
                  className="m-0 text-[16px] font-[650] tracking-normal text-ink"
                >
                  Already configured
                </h2>
                <Badge variant="green">{readyItems.length}</Badge>
              </div>
              <HelpText className="mb-0.5 mt-[-2px]">
                These secrets are already available for <code>{sandboxName}</code>. You don’t need
                to change them unless you want a sandbox-specific override or to rotate a value.
              </HelpText>
              <div className="flex flex-col gap-2.5">{readyItems.map(renderCard)}</div>
            </section>
          )}

          {optionalMissing.length > 0 &&
            (collapseOptional ? (
              <Disclosure
                tone="panel"
                className="launch-secrets-more"
                summary={
                  <span className="inline-flex items-center gap-2">
                    {readyItems.length > 0 ? "Other optional secrets" : "Optional secrets"}{" "}
                    <Badge>{optionalMissing.length}</Badge>
                  </span>
                }
              >
                <div className="flex flex-col gap-2.5 rounded-b-lg bg-surface p-3.5">
                  {optionalMissing.map(renderCard)}
                </div>
              </Disclosure>
            ) : (
              <section className="flex flex-col gap-2.5" aria-labelledby={`${id}-optional-head`}>
                <div className="flex items-center gap-2">
                  <h2
                    id={`${id}-optional-head`}
                    className="m-0 text-[16px] font-[650] tracking-normal text-ink"
                  >
                    Optional secrets
                  </h2>
                  <Badge>{optionalMissing.length}</Badge>
                </div>
                <div className="flex flex-col gap-2.5">{optionalMissing.map(renderCard)}</div>
              </section>
            ))}
        </>
      )}
    </div>
  );
}
