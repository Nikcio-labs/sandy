import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { CustomSecret, SecretRecord, SecretScopeKind } from "../../../domain/secrets";
import {
  SERVICE_SECRET_TYPE,
  canManageSecret,
  listSecrets,
  readSecrets,
  removeSecret,
  setSecret,
} from "../../../domain/secrets";
import { listSandboxes, type SandboxInfo } from "../../../domain/sandbox";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { Combobox } from "../../../common/components/Combobox";
import Icon from "../../../common/components/Icon";
import { SearchField } from "../../../common/components/SearchField";
import { SecretField } from "../../../common/components/SecretInput";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import { useDialogBackdropClose } from "../../../common/hooks/useDialogBackdropClose";
import { requiredValue, validateWith } from "../../../common/lib/validation";
import {
  ACTION_TIMEOUT_MS,
  ActionTimeoutError,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";
import "./Secrets.css";

/** The scope string the CLI uses for secrets every sandbox can use. */
const GLOBAL_SCOPE = "global";

const REREAD_TIMEOUT_MESSAGE =
  "The updated secret list did not finish loading. The sandbox CLI may be stuck; refresh to try again.";

/** Select sentinel for the "type it myself" branch of scope/name picks. */
const CUSTOM_OPTION = "\u0000custom";

/** The add dialog's scope input, lowercase before validation. */
function normalizeScope(raw: string) {
  const trimmed = raw.trim();
  return trimmed.toLowerCase() === GLOBAL_SCOPE ? GLOBAL_SCOPE : trimmed;
}

/** The charset the backend accepts for sandbox names that become CLI operands. Secret names get their own rule below: the CLI's credential store also allows `:`, which MCP gateway secret names rely on. */
function scopeCharsetError(value: string): string | null {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(value)) {
    return "Sandbox names start with a letter or digit and use only letters, digits, '.', '_' and '-'.";
  }
  return null;
}

/** The CLI's secret identifier grammar as Sandy supports it: real MCP credentials are reported as `mcp:<server>:header-<header>:endpoint` or `mcp:<server>:client_secret`. A name that still fails this rule is shown read-only, because the backend refuses it before the CLI can respond. */
function secretCharsetError(value: string): string | null {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/.test(value)) {
    return "Secret names start with a letter or digit and use only letters, digits, '.', '_', '-' and ':'.";
  }
  return null;
}

/** Mirrors the backend's sandbox-name rules: the name becomes a CLI flag and must survive that trip. Global is the only non-sandbox scope the add form accepts; the registry-only `host-only` is never offered. */
function validateScope(scope: string): string | null {
  if (scope === GLOBAL_SCOPE) return null;
  if (!scope) return "Enter a sandbox name.";
  return scopeCharsetError(scope);
}

/** Mirrors the backend's secret-name rules: the name is a positional CLI operand, and a leading dash would make the CLI reparse it as a flag. */
function validateName(name: string): string | null {
  if (!name) return "Enter a secret name.";
  return secretCharsetError(name);
}

/** One scope group in the secrets pane. */
interface ScopeGroup {
  scope: string;
  scopeKind: SecretScopeKind;
  secrets: SecretRecord[];
}

/** The pending row driving the set or remove dialog. */
interface PendingSecret {
  type: string;
  scope: string;
  name: string;
}

/** Settings → Secrets: every credential the installed CLI reports (`sbx secret ls --json`), grouped by scope with a write-only value dialog. Sandy renders the CLI's names, scopes, types, and masked previews verbatim — no service list is maintained here, and stored values can only be replaced, never read. Registry pull credentials are read-only: the service-secret command form cannot address them. */
export default function Secrets() {
  const [list, setList] = useState<Awaited<ReturnType<typeof listSecrets>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  // A write that succeeded but whose re-read failed must not read as a failed write: the stored value changed, only the refreshed list is missing.
  const [savedUnread, setSavedUnread] = useState(false);
  // The newest read wins. A read that started before a write can resolve after the post-write read and would otherwise restore the pre-write preview.
  const latestRead = useRef(0);
  // Which dialog is open, if any: the union keeps set and remove exclusive.
  const [dialog, setDialog] = useState<
    | null
    | { kind: "set"; target: PendingSecret }
    | { kind: "remove"; target: PendingSecret }
    | { kind: "add" }
  >(null);

  const load = useCallback(async (fresh = false) => {
    const ticket = ++latestRead.current;
    try {
      const next = await (fresh ? readSecrets() : listSecrets());
      if (ticket !== latestRead.current) return;
      setList(next);
    } catch (failure) {
      if (ticket !== latestRead.current) return;
      setError(String(failure));
      setSavedUnread(fresh);
    } finally {
      if (ticket === latestRead.current) setLoading(false);
    }
  }, []);

  const refresh = useCallback(
    async (fresh = false) => {
      setLoading(true);
      setError(null);
      setSavedUnread(false);
      await load(fresh);
    },
    [load],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const secrets = useMemo(() => list?.secrets ?? [], [list]);
  // Scope groups preserve the CLI's first-seen order; a group's header row is what shows where each secret lives, so grouping is by scope, not a rebuilt service list.
  const groups = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    const matches = (secret: SecretRecord) =>
      !needle || `${secret.name} ${secret.scope}`.toLowerCase().includes(needle);
    const order: string[] = [];
    const byScope = new Map<string, ScopeGroup>();
    for (const secret of secrets) {
      if (!byScope.has(secret.scope)) {
        byScope.set(secret.scope, {
          scope: secret.scope,
          scopeKind: secret.scopeKind,
          secrets: [],
        });
        order.push(secret.scope);
      }
      if (matches(secret)) byScope.get(secret.scope)!.secrets.push(secret);
    }
    return order.map((scope) => byScope.get(scope)!);
  }, [secrets, filter]);

  const run = async (key: string, action: () => Promise<unknown>) => {
    if (busyKey) return;
    setBusyKey(key);
    setError(null);
    setSavedUnread(false);
    let abandoned = false;
    let wrote = false;
    let readTicket: number | null = null;
    try {
      await withActionTimeout(
        ACTION_TIMEOUT_MS,
        "The secret change did not finish. The sandbox CLI may be stuck; try again.",
        async () => {
          await action();
          // A timed-out write can still resolve later; ignore it rather than starting an untimed re-read after the dialog unlocked.
          if (abandoned) return;
          wrote = true;
          // Add, set and remove all change the stored list, so this read must not join one that started before the write.
          const pending = refresh(true);
          readTicket = latestRead.current;
          await pending;
        },
      );
    } catch (failure) {
      abandoned = true;
      if (!wrote) throw failure;
      // The write landed and only the list re-read overran the deadline. Ignore that read if it answers late, keep the previous list, and surface the same saved-unread state as a failed re-read rather than reporting a failed write.
      if (readTicket !== null && readTicket === latestRead.current) {
        latestRead.current += 1;
        setLoading(false);
        setError(
          failure instanceof ActionTimeoutError
            ? REREAD_TIMEOUT_MESSAGE
            : actionErrorMessage(failure),
        );
        setSavedUnread(true);
      }
    } finally {
      setBusyKey(null);
    }
  };

  // A service secret and a registry credential can share a scope and name; the type keeps their rows distinct.
  const busyKeyOf = (secret: SecretRecord) =>
    `${secret.scope}\u0000${secret.type}\u0000${secret.name}`;

  return (
    <section className="pane-section" aria-busy={loading}>
      <p className="paneintro">
        Secrets are grouped by scope. You can replace a service secret’s value, but never reveal it.
        Registry credentials are read-only here and are managed in a terminal.
      </p>
      <div className="split pane-toolbar">
        <SearchField
          value={filter}
          onChange={setFilter}
          placeholder="Filter secrets…"
          label="Filter secrets"
          wide
          className="pane-search"
        />
        <div className="actions">
          <button
            type="button"
            className="btn small primary"
            onClick={() => setDialog({ kind: "add" })}
            disabled={loading}
          >
            <Icon name="plus" size={14} /> Add secret
          </button>
          <button
            type="button"
            className="btn small"
            onClick={() => void refresh()}
            disabled={loading}
          >
            <Icon name="refresh" size={14} /> Refresh
          </button>
        </div>
      </div>
      {error && (
        <ErrorBanner
          title={
            savedUnread
              ? "Saved, but the updated list could not be read."
              : "Couldn’t read stored secrets."
          }
          actionLabel={savedUnread ? "Refresh" : "Try again"}
          onAction={() => void refresh()}
        >
          {savedUnread && <p>The change was saved. Refresh to see the updated list.</p>}
          <p>{error}</p>
        </ErrorBanner>
      )}
      {loading && list === null && (
        <p className="statusline" role="status">
          <span className="spinner" /> Reading stored secrets…
        </p>
      )}
      {list !== null && secrets.length === 0 && (
        <p className="note">
          The CLI reported no stored secrets. Kits that need a credential will offer to set one when
          you launch them.
        </p>
      )}
      {groups.map((group) => (
        <section key={group.scope} className="secretscope" aria-label={scopeTitle(group)}>
          <h3 className="secretscopehead">
            <Icon name={scopeIcon(group)} size={15} />
            {scopeTitle(group)}
            <span className="badge accent">{group.secrets.length}</span>
          </h3>
          <div className="secretlist">
            {group.secrets.map((secret) => {
              const key = busyKeyOf(secret);
              return (
                <SecretRow
                  key={key}
                  secret={secret}
                  shadowed={list?.shadowedServices.includes(secret.name) ?? false}
                  busy={busyKey === key}
                  // The CLI can report identifiers Sandy's rule rejects (for example a nested `/` segment). Showing them read-only beats a button that is guaranteed to fail.
                  unmanageable={validateName(secret.name) !== null}
                  onSet={() =>
                    setDialog({
                      kind: "set",
                      target: { type: secret.type, scope: secret.scope, name: secret.name },
                    })
                  }
                  onRemove={() =>
                    setDialog({
                      kind: "remove",
                      target: { type: secret.type, scope: secret.scope, name: secret.name },
                    })
                  }
                />
              );
            })}
            {list !== null && filter && group.secrets.length === 0 && (
              <p className="note">No secrets match “{filter}” in this scope.</p>
            )}
          </div>
        </section>
      ))}
      {list !== null && filter && groups.every((group) => group.secrets.length === 0) && (
        <p className="note">No secrets match “{filter}”.</p>
      )}
      {list !== null && list.envOnlyCount > 0 && (
        <p className="help">
          {list.envOnlyCount} environment variable{list.envOnlyCount === 1 ? "" : "s"} on this
          machine look like credentials. Run <code>sbx secret import</code> in a terminal to store
          them.
        </p>
      )}
      {list !== null && list.customSecrets.length > 0 && (
        <>
          <h3 className="secrets subsection">Custom secrets</h3>
          <p className="help">
            Placeholders managed by <code>sbx</code>: requests from sandboxes to the listed targets
            are authenticated by the proxy without the value entering the sandbox.
          </p>
          <div className="secretlist">
            {list.customSecrets.map((entry, index) => (
              <CustomSecretRow key={index} entry={entry} />
            ))}
          </div>
        </>
      )}
      {dialog?.kind === "add" && (
        <AddSecretDialog
          knownNames={secrets.filter(canManageSecret).map((secret) => secret.name)}
          knownScopes={groups
            .filter((group) => group.scopeKind !== "hostOnly")
            .map((group) => group.scope)}
          onClose={() => setDialog(null)}
          onAdd={(scope, name, value) =>
            run("add", async () => {
              await setSecret(SERVICE_SECRET_TYPE, scope, name, value);
            })
          }
        />
      )}
      {dialog?.kind === "set" && (
        <SetSecretDialog
          pending={dialog.target}
          onClose={() => setDialog(null)}
          onSet={(value) =>
            run(
              `${dialog.target.scope}\u0000${dialog.target.type}\u0000${dialog.target.name}`,
              async () => {
                await setSecret(
                  dialog.target.type,
                  dialog.target.scope,
                  dialog.target.name,
                  value,
                );
              },
            )
          }
        />
      )}
      {dialog?.kind === "remove" && (
        <RemoveSecretDialog
          pending={dialog.target}
          onClose={() => setDialog(null)}
          onRemove={() =>
            run(
              `${dialog.target.scope}\u0000${dialog.target.type}\u0000${dialog.target.name}`,
              async () => {
                await removeSecret(dialog.target.type, dialog.target.scope, dialog.target.name);
              },
            )
          }
        />
      )}
    </section>
  );
}

function scopeTitle(group: ScopeGroup) {
  switch (group.scopeKind) {
    case "global":
      return "Global (all sandboxes)";
    case "hostOnly":
      return "Host only (this machine)";
    case "sandbox":
      return group.scope;
  }
}

function scopeIcon(group: ScopeGroup) {
  switch (group.scopeKind) {
    case "global":
      return "globe";
    case "hostOnly":
      return "shield";
    case "sandbox":
      return "box";
  }
}

/** Where a registry pull credential is used, from the CLI's `scope`. */
function registryScopeDescription(secret: SecretRecord) {
  switch (secret.scopeKind) {
    case "hostOnly":
      return "Used for template and kit pulls on this machine; never injected into sandboxes.";
    case "global":
      return "Injected by the proxy into every new sandbox's registry login; never enters the sandbox.";
    case "sandbox":
      return `Injected by the proxy into ${secret.scope}'s registry login; never enters the sandbox.`;
  }
}

function SecretRow({
  secret,
  shadowed,
  busy,
  unmanageable,
  onSet,
  onRemove,
}: {
  secret: SecretRecord;
  /** Another stored credential wins at runtime; the value here is inert. */
  shadowed: boolean;
  /** This row's request, or any in-flight request that locks the editor. */
  busy: boolean;
  /** The CLI reports a name Sandy's secret-name rule rejects. */
  unmanageable: boolean;
  onSet: () => void;
  onRemove: () => void;
}) {
  const registry = secret.type === "registry";
  return (
    <article className="secret">
      <div className="settinginfo">
        <strong>{secret.name}</strong>
        <p>
          {secret.preview}
          {shadowed && " — shadowed: another stored credential takes precedence"}
        </p>
        {registry && (
          <p className="help">
            {registryScopeDescription(secret)} Registry credentials are read-only here; manage{" "}
            <code>{secret.name}</code> with <code>sbx secret set --registry</code> or{" "}
            <code>sbx secret rm --registry</code> in a terminal.
          </p>
        )}
        {unmanageable && !registry && (
          <p className="help">
            This name can only be managed with <code>sbx secret rm</code> in a terminal.
          </p>
        )}
        <div className="actions settingbadges">
          <span className="badge">{registry ? "registry credential" : secret.type}</span>
        </div>
      </div>
      <div className="settingcontrols">
        {canManageSecret(secret) ? (
          <div className="actions settingapply">
            <button
              type="button"
              className="btn small"
              disabled={busy || unmanageable}
              onClick={onSet}
            >
              Set value
            </button>
            <button
              type="button"
              className="btn small danger"
              disabled={busy || unmanageable}
              onClick={onRemove}
            >
              <Icon name="trash" size={14} /> Remove
            </button>
          </div>
        ) : (
          <span className="help">Read-only here</span>
        )}
      </div>
    </article>
  );
}

/** Asks for the new value, then stores it. The input starts empty and the dialog stays open on failure, so a rejected value can be retried without retyping. */
function SetSecretDialog({
  pending,
  onClose,
  onSet,
}: {
  pending: PendingSecret;
  onClose: () => void;
  /** Returns the outcome so the dialog can stay open on failure. */
  onSet: (value: string) => Promise<void>;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useMountedRef();
  const actionLock = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const [failure, setFailure] = useState("");
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!dialog.current?.open) {
      dialog.current?.showModal();
      input.current?.focus();
    }
  }, []);

  const close = () => {
    if (actionLock.current) return;
    dialog.current?.close();
  };
  const backdrop = useDialogBackdropClose(close);

  const store = async () => {
    const trimmed = value.trim();
    if (actionLock.current || !trimmed) return;
    actionLock.current = true;
    setSaving(true);
    try {
      setFailure("");
      await onSet(trimmed);
      if (!mounted.current) return;
      dialog.current?.close();
    } catch (error) {
      if (mounted.current) {
        setFailure(actionErrorMessage(error));
        actionLock.current = false;
        setSaving(false);
      }
    }
  };

  return (
    <dialog
      ref={dialog}
      className="appdialog"
      aria-labelledby={`${id}-set-title`}
      onCancel={(event) => {
        if (actionLock.current) event.preventDefault();
      }}
      onClose={() => {
        setValue("");
        onClose();
      }}
      {...backdrop}
    >
      <div aria-busy={saving}>
        <div className="sectionhead">
          <h2 id={`${id}-set-title`}>Set {pending.name}</h2>
          <button
            type="button"
            className="iconbtn"
            aria-label="Close set-value dialog"
            disabled={saving}
            onClick={close}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <p className="help intro">
          {pending.scope === "global"
            ? "This value becomes available to every sandbox through the proxy."
            : `This value becomes available to ${pending.scope} through the proxy.`}{" "}
          It replaces what is stored and is never shown again.
        </p>
        <SecretField
          inputRef={input}
          label="New value"
          autoComplete="off"
          disabled={saving}
          value={value}
          validate={requiredValue}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && value.trim()) void store();
          }}
        />
        {failure && (
          <p className="inline-error" role="alert">
            {failure}
          </p>
        )}
        <div className="actionbar end">
          <button type="button" className="btn" onClick={close} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={saving || !value.trim()}
            onClick={() => void store()}
          >
            {saving ? (
              <>
                <span className="spinner" /> Setting…
              </>
            ) : (
              "Set secret"
            )}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** Asks for confirmation, then removes the secret from its scope. */
function RemoveSecretDialog({
  pending,
  onClose,
  onRemove,
}: {
  pending: PendingSecret;
  onClose: () => void;
  /** Returns the outcome so the dialog can stay open on failure. */
  onRemove: () => Promise<void>;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useMountedRef();
  const actionLock = useRef(false);
  const [removing, setRemoving] = useState(false);
  const [failure, setFailure] = useState("");

  useEffect(() => {
    if (!dialog.current?.open) {
      dialog.current?.showModal();
      dialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
    }
  }, []);

  const close = () => {
    if (actionLock.current) return;
    dialog.current?.close();
  };
  const backdrop = useDialogBackdropClose(close);

  const remove = async () => {
    if (actionLock.current) return;
    actionLock.current = true;
    setRemoving(true);
    try {
      setFailure("");
      await onRemove();
      if (!mounted.current) return;
      dialog.current?.close();
    } catch (error) {
      if (mounted.current) {
        setFailure(actionErrorMessage(error));
        actionLock.current = false;
        setRemoving(false);
      }
    }
  };

  return (
    <dialog
      ref={dialog}
      className="appdialog"
      aria-labelledby={`${id}-remove-title`}
      aria-describedby={`${id}-remove-description`}
      onCancel={(event) => {
        if (actionLock.current) event.preventDefault();
      }}
      onClose={onClose}
      {...backdrop}
    >
      <div aria-busy={removing}>
        <div className="sectionhead">
          <h2 id={`${id}-remove-title`}>Remove {pending.name}?</h2>
          <button
            type="button"
            className="iconbtn"
            aria-label="Close remove dialog"
            disabled={removing}
            onClick={close}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <p className="help intro" id={`${id}-remove-description`}>
          {pending.scope === "global"
            ? "Sandboxes will no longer authenticate through this service until a new value is stored."
            : `${pending.scope} will no longer authenticate through this service until a new value is stored.`}
        </p>
        {failure && (
          <p className="inline-error" role="alert">
            {failure}
          </p>
        )}
        <div className="actionbar end">
          <button type="button" className="btn" onClick={close} disabled={removing}>
            Cancel
          </button>
          <button
            type="button"
            className="btn danger"
            onClick={() => void remove()}
            disabled={removing}
          >
            {removing ? (
              <>
                <span className="spinner" /> Removing…
              </>
            ) : (
              <>
                <Icon name="trash" size={16} /> Remove secret
              </>
            )}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** Creates a secret in any scope: pick a known sandbox scope, pick a running sandbox, or type a sandbox name that does not exist yet (sbx accepts secrets for sandboxes before their first launch). Names become positional CLI operands, so they must start with a letter or digit; the secret-name rule also allows `:` so an MCP gateway secret can be restored by the name the CLI reports. */
function AddSecretDialog({
  knownNames,
  knownScopes,
  onClose,
  onAdd,
}: {
  knownNames: string[];
  knownScopes: string[];
  onClose: () => void;
  /** Returns the outcome so the dialog can stay open on failure. */
  onAdd: (scope: string, name: string, value: string) => Promise<void>;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useMountedRef();
  const actionLock = useRef(false);
  const first = useRef<HTMLInputElement>(null);
  const [scopeChoice, setScopeChoice] = useState("");
  const [customScope, setCustomScope] = useState("");
  const [nameChoice, setNameChoice] = useState("");
  const [customName, setCustomName] = useState("");
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const [sandboxes, setSandboxes] = useState<SandboxInfo[] | null>(null);

  useEffect(() => {
    if (!dialog.current?.open) {
      dialog.current?.showModal();
      first.current?.focus();
    }
    // The sandbox list backs the scope suggestions; a failure just means fewer suggestions, which the manual input already covers.
    listSandboxes()
      .then(setSandboxes)
      .catch(() => setSandboxes([]));
  }, []);

  const close = () => {
    if (actionLock.current) return;
    dialog.current?.close();
  };
  const backdrop = useDialogBackdropClose(close);

  const scopeOptions = useMemo(() => {
    const options = new Set<string>(knownScopes);
    for (const sandbox of sandboxes ?? []) options.add(sandbox.name);
    options.delete(GLOBAL_SCOPE);
    return [...options];
  }, [knownScopes, sandboxes]);

  const scope = scopeChoice === CUSTOM_OPTION ? customScope : scopeChoice;
  const name = nameChoice === CUSTOM_OPTION ? customName : nameChoice;
  const scopeProblem = validateScope(normalizeScope(scope));
  const nameProblem = validateName(name.trim());
  const ready = !scopeProblem && !nameProblem && Boolean(value.trim());

  const add = async () => {
    const target = normalizeScope(scope);
    const service = name.trim();
    if (actionLock.current || !target || !service || !value.trim()) return;
    if (scopeProblem || nameProblem) return;
    actionLock.current = true;
    setSaving(true);
    try {
      setFailure("");
      await onAdd(target, service, value.trim());
      if (!mounted.current) return;
      dialog.current?.close();
    } catch (error) {
      if (mounted.current) {
        setFailure(actionErrorMessage(error));
        actionLock.current = false;
        setSaving(false);
      }
    }
  };

  return (
    <dialog
      ref={dialog}
      className="appdialog"
      aria-labelledby={`${id}-add-title`}
      onCancel={(event) => {
        if (actionLock.current) event.preventDefault();
      }}
      onClose={() => {
        setScopeChoice("");
        setCustomScope("");
        setNameChoice("");
        setCustomName("");
        setValue("");
        onClose();
      }}
      {...backdrop}
    >
      <div aria-busy={saving}>
        <div className="sectionhead">
          <h2 id={`${id}-add-title`}>Add secret</h2>
          <button
            type="button"
            className="iconbtn"
            aria-label="Close add-secret dialog"
            disabled={saving}
            onClick={close}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <p className="help intro">
          Choose where to use this credential. Its value won’t be shown again.
        </p>
        <div className="fields secret-fields">
          <div className="field">
            <label htmlFor={`${id}-scope`}>Scope</label>
            <Combobox
              id={`${id}-scope`}
              inputRef={first}
              value={scopeChoice === CUSTOM_OPTION ? customScope : scopeChoice}
              onChange={(next) => {
                if (next === GLOBAL_SCOPE) {
                  setScopeChoice(GLOBAL_SCOPE);
                } else {
                  setScopeChoice(CUSTOM_OPTION);
                  setCustomScope(next);
                }
              }}
              options={[GLOBAL_SCOPE, ...scopeOptions]}
              renderOption={(option) =>
                option === GLOBAL_SCOPE ? "Global — every sandbox" : option
              }
              placeholder="global or a sandbox name"
              label="Scope"
              disabled={saving}
              emptyHint="Type a sandbox name — the secret applies once it exists."
              describedBy={`${id}-scope-help`}
              validate={validateWith((next) => validateScope(normalizeScope(next)))}
            />
            <span className="help" id={`${id}-scope-help`}>
              Use “global” for all sandboxes, or name a sandbox that exists or will exist.
            </span>
          </div>
          <div className="field">
            <label htmlFor={`${id}-name`}>Secret name</label>
            <Combobox
              id={`${id}-name`}
              value={nameChoice === CUSTOM_OPTION ? customName : nameChoice}
              onChange={(next) => {
                setNameChoice(next === "" ? "" : CUSTOM_OPTION);
                setCustomName(next);
              }}
              options={knownNames}
              placeholder="e.g. github"
              label="Secret name"
              disabled={saving}
              emptyHint="Type a name — the CLI decides which services it knows."
              describedBy={`${id}-name-help`}
              validate={validateWith((next) => validateName(next.trim()))}
            />
            <span className="help" id={`${id}-name-help`}>
              Choose a service or type a name. Letters, digits, '.', '_', '-' and ':' only.
            </span>
          </div>
        </div>
        <SecretField
          label="New value"
          autoComplete="off"
          disabled={saving}
          value={value}
          validate={requiredValue}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && ready) void add();
          }}
        />
        {failure && (
          <p className="inline-error" role="alert">
            {failure}
          </p>
        )}
        <div className="actionbar end">
          <button type="button" className="btn" onClick={close} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={saving || !ready}
            onClick={() => void add()}
          >
            {saving ? (
              <>
                <span className="spinner" /> Adding…
              </>
            ) : (
              "Add secret"
            )}
          </button>
        </div>
      </div>
    </dialog>
  );
}

function CustomSecretRow({ entry }: { entry: CustomSecret }) {
  const { scope, targets, placeholder, environmentVariable } = entry;
  return (
    <article className="secret">
      <div className="settinginfo">
        <strong>{targets.join(", ") || placeholder || "Custom secret"}</strong>
        <p>{environmentVariable && `Sandbox env var: ${environmentVariable}`}</p>
        <div className="actions settingbadges">
          <span className="badge accent">
            {scope === "global" ? "global scope" : `sandbox: ${scope}`}
          </span>
        </div>
      </div>
    </article>
  );
}
