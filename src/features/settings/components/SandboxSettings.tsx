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
import "./SandboxSettings.css";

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
    <section className="pane-section" aria-busy={loading}>
      <p className="paneintro">
        Switches save immediately. For other values, choose Apply. Environment variables take
        precedence.
      </p>
      <div className="split pane-toolbar">
        <SearchField
          value={filter}
          onChange={setFilter}
          placeholder="Filter settings…"
          label="Filter settings"
          wide
          className="pane-search"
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
        <p className="statusline" role="status">
          <Spinner /> Reading sandbox settings…
        </p>
      )}
      {settings !== null && settings.length === 0 && (
        <Banner as="p" variant="note">
          The CLI reported no settings. Check that <code>sbx</code> is installed and its daemon is
          reachable, then refresh.
        </Banner>
      )}
      <div className="settinglist">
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
    <article className={wide ? "setting setting-wide" : "setting"}>
      <div className="settinginfo">
        <strong>{setting.key}</strong>
        <p>{setting.description}</p>
        <div className="actions settingbadges">
          <Badge >{setting.type}</Badge>
          <Badge >{setting.source}</Badge>
          {setting.requiresRestart && <Badge >daemon restart</Badge>}
          {setting.environmentVariable && (
            <Badge >{setting.environmentVariable}</Badge>
          )}
        </div>
      </div>
      <div className="settingcontrols">
        {setting.error ? (
          <p className="help setting-error">{setting.error}</p>
        ) : setting.type === "bool" ? (
          <div className="actions settingbool">
            <SwitchField
              checked={currentValue(setting) === true}
              aria-label={setting.key}
              disabled={busy}
              onChange={() => onApply(false)}
            />
          </div>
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
            className="settingvalue"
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
            className="fieldcontrol settingvalue"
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
          <div className="actions settingapply">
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
          </div>
        )}
      </div>
      {error && (
        <div className="settingrow-error" ref={errorRef}>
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
