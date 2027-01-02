import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Banner } from "../../../common/components/Banner";
import { Button } from "../../../common/components/Button";
import { Spinner } from "../../../common/components/Progress";
import { Badge } from "../../../common/components/Badge";
import type { SettingRecord } from "../../../domain/settings";
import { listSettings, readSettings, setSetting, unsetSetting } from "../../../domain/settings";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import Icon from "../../../common/components/Icon";
import { SearchField } from "../../../common/components/SearchField";
import { SelectField } from "../../../common/components/SelectField";
import { SwitchField } from "../../../common/components/SwitchField";
import { TextAreaField } from "../../../common/components/TextAreaField";
import { TextField } from "../../../common/components/TextField";
import { validateWith } from "../../../common/lib/validation";
import { ActionGroup, HelpText, StatusLine } from "../../../common/components/ActionBar";
import { cn } from "../../../common/lib/cn";

/** Settings → Sandbox settings: a generic editor over every record the installed CLI reports (`sbx settings ls --json`). Sandy renders the CLI's keys, types, defaults, and sources verbatim — no key list is maintained here, so future CLI settings appear without app changes. */
export default function SandboxSettings() {
  const [settings, setSettings] = useState<SettingRecord[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  // Unapplied text edits per key; booleans apply immediately.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState<ActionError | null>(null);
  // The newest read wins. A read that started before a write can resolve after the post-write read and would otherwise restore the pre-write list.
  const latestRead = useRef(0);
  const applyingKey = useRef<string | null>(null);

  const load = useCallback(async (fresh = false) => {
    const ticket = ++latestRead.current;
    try {
      const next = await (fresh ? readSettings() : listSettings());
      if (ticket !== latestRead.current) return;
      setSettings(next);
    } catch (failure) {
      if (ticket !== latestRead.current) return;
      const message = String(failure);
      // A write that succeeded but whose re-read failed must not read as a failed write: keep the error on the row the user acted on, where it stays visible even when the row is scrolled far down the list.
      if (fresh && applyingKey.current) {
        setActionError({ key: applyingKey.current, message, savedUnread: true });
        setError(null);
      } else {
        setError(message);
      }
    } finally {
      if (ticket === latestRead.current) setLoading(false);
    }
  }, []);

  const refresh = useCallback(
    async (fresh = false) => {
      setLoading(true);
      setError(null);
      setActionError(null);
      await load(fresh);
    },
    [load],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(
    () =>
      (settings ?? []).filter((setting) =>
        `${setting.key} ${setting.description}`.toLowerCase().includes(filter.trim().toLowerCase()),
      ),
    [settings, filter],
  );

  const apply = async (setting: SettingRecord, reset: boolean) => {
    if (busyKey) return;
    setBusyKey(setting.key);
    applyingKey.current = setting.key;
    setError(null);
    setActionError(null);
    try {
      if (reset) {
        await unsetSetting(setting.key);
      } else {
        let value: unknown;
        if (setting.type === "bool") {
          value = currentValue(setting) !== true;
        } else {
          const raw = drafts[setting.key] ?? "";
          value =
            setting.type === "json"
              ? parseJson(raw)
              : setting.type === "int" || setting.type === "float"
                ? parseNumber(raw, setting.type)
                : raw;
        }
        await setSetting(setting.key, value);
      }
      await refresh(true);
      setDrafts((previous) => {
        const next = { ...previous };
        delete next[setting.key];
        return next;
      });
    } catch (failure) {
      setActionError({ key: setting.key, message: String(failure), savedUnread: false });
      setError(null);
    } finally {
      applyingKey.current = null;
      setBusyKey(null);
    }
  };

  return (
    <section className="pane-section min-w-0" aria-busy={loading}>
      <p className="mb-1.5 text-body-sm text-muted">
        Switches save immediately. For other values, choose Apply. Environment variables take
        precedence.
      </p>
      <div className="sticky top-[calc(-1*var(--pane-pad-y,20px))] z-[1] mb-0 flex flex-wrap items-center justify-between gap-4 bg-paper py-2.5 [&_.btn.small]:min-h-[35px]">
        <SearchField
          value={filter}
          onChange={setFilter}
          placeholder="Filter settings…"
          label="Filter settings"
          wide
          className="m-0 min-w-[200px] flex-1"
        />
        <Button
          size="small"
          onClick={() => void refresh()}
          disabled={loading}
        >
          <Icon name="refresh" size={14} /> Refresh
        </Button>
      </div>
      {error && (
        <ErrorBanner
          title="The settings change could not be applied."
          actionLabel={settings === null ? "Try again" : undefined}
          onAction={settings === null ? () => void refresh() : undefined}
        >
          <p>{error}</p>
        </ErrorBanner>
      )}
      {loading && settings === null && (
        <StatusLine>
          <Spinner /> Reading sandbox settings…
        </StatusLine>
      )}
      {settings !== null && settings.length === 0 && (
        <Banner as="p" variant="note">
          The CLI reported no settings. Check that <code>sbx</code> is installed and its daemon is
          reachable, then refresh.
        </Banner>
      )}
      <div className="flex flex-col rounded-lg border border-line bg-surface px-5 shadow-panel max-narrow:px-3.5">
        {visible.map((setting) => (
          <SettingRow
            key={setting.key}
            setting={setting}
            busy={busyKey !== null}
            draft={drafts[setting.key] ?? currentText(setting)}
            onDraft={(value) => setDrafts((previous) => ({ ...previous, [setting.key]: value }))}
            onApply={(reset) => void apply(setting, reset)}
            error={actionError?.key === setting.key ? actionError : null}
            onRefresh={() => void refresh()}
          />
        ))}
        {settings !== null && filter && visible.length === 0 && (
          <Banner as="p" variant="note">No settings match “{filter}”.</Banner>
        )}
      </div>
    </section>
  );
}

function parseJson(raw: string): unknown {
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Enter a JSON object or array as documented for this key.");
  }
  return parsed;
}

// Reject partial parses and rounding before serializing the value for the CLI.
function parseNumber(raw: string, kind: "int" | "float"): number {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error(`Enter a number for this ${kind} setting.`);
  if (kind === "int") {
    if (!/^-?\d+$/.test(trimmed)) {
      throw new Error("Enter a whole number for this int setting.");
    }
    const value = Number(trimmed);
    if (!Number.isSafeInteger(value)) {
      throw new Error("Enter a whole number this setting can store without rounding.");
    }
    return value;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) throw new Error("Enter a finite number for this float setting.");
  return value;
}

function numberProblem(raw: string, kind: "int" | "float"): string | null {
  try {
    parseNumber(raw, kind);
    return null;
  } catch (failure) {
    return failure instanceof Error ? failure.message : `Enter a number for this ${kind} setting.`;
  }
}

function jsonProblem(raw: string): string | null {
  try {
    parseJson(raw);
    return null;
  } catch (failure) {
    return failure instanceof Error ? failure.message : "Enter a JSON object or array.";
  }
}

type ActionError = {
  key: string;
  message: string;
  savedUnread: boolean;
};

function SettingRow({
  setting,
  busy,
  draft,
  onDraft,
  onApply,
  error,
  onRefresh,
}: {
  setting: SettingRecord;
  /** This row's request, or any in-flight request that locks the editor. */
  busy: boolean;
  draft: string;
  onDraft: (value: string) => void;
  onApply: (reset: boolean) => void;
  error: ActionError | null;
  onRefresh: () => void;
}) {
  const overridden = setting.source === "override";
  const dirty = setting.type !== "bool" && draft !== currentText(setting);
  const wide = setting.type === "json";
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [error]);
  return (
    <article
      className={cn(
        "grid items-start border-b border-line py-4 last:border-b-0 max-narrow:grid-cols-[minmax(0,1fr)] max-narrow:gap-2",
        wide ? "gap-2.5 grid-cols-[minmax(0,1fr)]" : "grid-cols-[minmax(0,1fr)_minmax(150px,260px)] gap-[18px]",
      )}
    >
      <div className="[&_p]:my-1.5 [&_p]:text-body-sm [&_p]:text-muted [&_strong]:block [&_strong]:select-text [&_strong]:text-body-sm [&_strong]:font-[650] [&_strong]:tracking-[-0.1px] [&_strong]:[overflow-wrap:anywhere]">
        <strong>{setting.key}</strong>
        <p>{setting.description}</p>
        <ActionGroup className="mt-sm">
          <Badge>{setting.type}</Badge>
          <Badge>{setting.source}</Badge>
          {setting.requiresRestart && <Badge>daemon restart</Badge>}
          {setting.environmentVariable && (
            <Badge>{setting.environmentVariable}</Badge>
          )}
        </ActionGroup>
      </div>
      <div
        className={cn(
          "flex flex-wrap gap-2 max-narrow:justify-start",
          wide
            ? "flex-col items-stretch justify-start [&_.field-bare]:flex-none [&_.field-feedback]:justify-start"
            : "items-center justify-end [&_.field-bare]:min-w-0 [&_.field-bare]:flex-[1_1_220px] [&_.field-feedback]:justify-end",
        )}
      >
        {setting.error ? (
          <HelpText className="m-0 text-red">{setting.error}</HelpText>
        ) : setting.type === "bool" ? (
          <ActionGroup className="justify-end">
            <SwitchField
              checked={currentValue(setting) === true}
              aria-label={setting.key}
              disabled={busy}
              onChange={() => onApply(false)}
            />
          </ActionGroup>
        ) : setting.options ? (
          <SelectField
            aria-label={setting.key}
            disabled={busy}
            value={draft}
            onChange={(event) => onDraft(event.target.value)}
          >
            {setting.options.map((option) => (
              <option key={option} value={option}>
                {option || "Not decided"}
              </option>
            ))}
          </SelectField>
        ) : setting.type === "json" ? (
          <TextAreaField
            className="px-2.5 py-2"
            aria-label={setting.key}
            rows={3}
            maxRows={14}
            autoGrow
            mono
            disabled={busy}
            value={draft}
            validate={validateWith(jsonProblem)}
            onChange={(event) => onDraft(event.target.value)}
          />
        ) : (
          <TextField
            className="fieldcontrol px-2.5 py-2"
            aria-label={setting.key}
            type={setting.type === "int" || setting.type === "float" ? "number" : "text"}
            step={setting.type === "int" ? 1 : "any"}
            disabled={busy}
            value={draft}
            validate={
              setting.type === "int" || setting.type === "float"
                ? validateWith((value) => numberProblem(value, setting.type as "int" | "float"))
                : undefined
            }
            onChange={(event) => onDraft(event.target.value)}
          />
        )}
        {!setting.error && (dirty || overridden) && (
          <ActionGroup
            className={cn(
              "shrink-0 max-narrow:justify-start",
              wide && "justify-end",
            )}
          >
            {overridden && (
              <Button
                size="small"
                disabled={busy}
                onClick={() => onApply(true)}
              >
                Reset
              </Button>
            )}
            {dirty && (
              <Button
                size="small" variant="primary"
                disabled={busy}
                onClick={() => onApply(false)}
              >
                Apply
              </Button>
            )}
          </ActionGroup>
        )}
      </div>
      {error && (
        <div className="col-span-full min-w-0 [&_.banner.error]:m-0" ref={errorRef}>
          <ErrorBanner
            title={
              error.savedUnread
                ? "Saved, but the updated list could not be read."
                : "The settings change could not be applied."
            }
            actionLabel={error.savedUnread ? "Refresh" : undefined}
            onAction={error.savedUnread ? onRefresh : undefined}
          >
            {error.savedUnread && <p>The change was saved. Refresh to see the updated list.</p>}
            <p>{error.message}</p>
          </ErrorBanner>
        </div>
      )}
    </article>
  );
}

function valueText(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function currentValue(setting: SettingRecord) {
  if (setting.error) return undefined;
  return setting.value === undefined && setting.source === "default"
    ? setting.default
    : setting.value;
}

function currentText(setting: SettingRecord) {
  const value = currentValue(setting);
  if (value === undefined) return "";
  if (setting.type === "json") return JSON.stringify(value, null, 2);
  return valueText(value);
}
