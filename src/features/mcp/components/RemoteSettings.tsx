import type { McpRemoteSettings } from "../../../domain/mcp";
import { CheckboxField } from "../../../common/components/CheckboxField";
import { SecretField } from "../../../common/components/SecretInput";
import { TextAreaField } from "../../../common/components/TextAreaField";
import { TextField } from "../../../common/components/TextField";
import {
  absoluteUriCheck,
  portCheck,
  urlCheck,
  validateWith,
} from "../../../common/lib/validation";
import { SecretRows, type SecretRow } from "./SecretRows";

export const initialRemote = {
  skipAuth: false,
  clientId: "",
  clientSecret: "",
  metadata: "",
  resource: "",
  scopes: "",
  noScope: false,
  callbackPort: "",
  identityHeaders: false,
  disableHttp2: false,
  headers: [] as SecretRow[],
};
type Draft = typeof initialRemote;

function metadataCheck(value: string): string | null {
  if (!value.includes("://")) return null;
  return urlCheck(value, "a metadata URL");
}

export function remoteSettings(draft: Draft): McpRemoteSettings {
  return {
    metadata: draft.metadata.trim(),
    resource: draft.resource.trim(),
    scopes: draft.noScope ? [] : draft.scopes.split(/\s+/).filter(Boolean),
    noScope: draft.noScope,
    callbackPort: draft.callbackPort ? Number(draft.callbackPort) : null,
    identityHeaders: draft.identityHeaders,
    disableHttp2: draft.disableHttp2,
    headers: draft.headers
      .filter((row) => row.key.trim() || row.value)
      .map(({ key, value }) => ({ key: key.trim(), value: value.trim() })),
    clientSecret: draft.clientSecret.trim(),
  };
}

export function remoteError(draft: Draft) {
  const { headers, clientSecret, callbackPort, resource, metadata } = remoteSettings(draft);
  if (clientSecret && !draft.clientId.trim()) return "Enter the client ID for this client secret.";
  if (
    callbackPort !== null &&
    (!Number.isInteger(callbackPort) || callbackPort < 1 || callbackPort > 65535)
  )
    return "Use a callback port from 1 to 65535.";
  if (resource && (!URL.canParse(resource) || !new URL(resource).host || resource.includes("#")))
    return "Enter an absolute resource URI with a host and no fragment.";
  if (metadata.includes("://") && (!URL.canParse(metadata) || !/^https?:/i.test(metadata)))
    return "Enter a metadata file path or HTTP(S) URL.";
  const keys = new Set<string>();
  for (const { key, value } of headers) {
    if (!/^[a-zA-Z0-9_-]+$/.test(key) || !value)
      return "Each HTTP header needs a name and a value.";
    if (keys.has(key.toLowerCase())) return "Use each HTTP header name only once.";
    keys.add(key.toLowerCase());
  }
  return null;
}

export function RemoteSettings({
  value,
  syncedHeaders = false,
  onChange,
}: {
  value: Draft;
  syncedHeaders?: boolean;
  onChange: (draft: Draft) => void;
}) {
  const update = (patch: Partial<Draft>) => onChange({ ...value, ...patch });
  const headerCount = value.headers.filter((row) => row.key.trim() || row.value).length;

  return (
    <details className="mcp-advanced">
      <summary>
        <span>Advanced</span>
        {headerCount > 0 && (
          <span className="mcp-summary-meta">
            {headerCount} {headerCount === 1 ? "header" : "headers"}
          </span>
        )}
      </summary>
      <div className="mcp-advanced-body">
        <div className="mcp-checks">
          <CheckboxField
            label="Sign in later"
            checked={value.skipAuth}
            onChange={(event) =>
              update({ skipAuth: event.target.checked, noScope: false, callbackPort: "" })
            }
          />
          {!value.skipAuth && (
            <CheckboxField
              label="Request no scopes at sign-in"
              checked={value.noScope}
              onChange={(event) => update({ noScope: event.target.checked })}
            />
          )}
          <CheckboxField
            label="Send sandbox name and ID headers"
            checked={value.identityHeaders}
            onChange={(event) => update({ identityHeaders: event.target.checked })}
          />
          <CheckboxField
            label="Use HTTP/1.1 instead of HTTP/2"
            checked={value.disableHttp2}
            onChange={(event) => update({ disableHttp2: event.target.checked })}
          />
        </div>
        <p className="help">
          With Sign in later checked, save now and authorize from Saved when you’re ready.
        </p>
        <div className="mcp-fields">
          <TextField
            label="Client ID (optional)"
            value={value.clientId}
            placeholder="Only for a pre-registered OAuth app"
            onChange={(event) => update({ clientId: event.target.value })}
          />
          <SecretField
            label="Client secret (optional)"
            value={value.clientSecret}
            placeholder="Only for a confidential OAuth app"
            onChange={(event) => update({ clientSecret: event.target.value })}
          />
          {!value.skipAuth && (
            <TextField
              label="Callback port"
              inputMode="numeric"
              placeholder="Automatic unless your OAuth app requires a fixed port"
              value={value.callbackPort}
              validate={validateWith(portCheck, { optional: true })}
              onChange={(event) => update({ callbackPort: event.target.value })}
            />
          )}
          <TextField
            label="Authorization server metadata"
            value={value.metadata}
            placeholder="Metadata JSON file path or URL if discovery is unavailable"
            validate={validateWith(metadataCheck, { optional: true })}
            onChange={(event) => update({ metadata: event.target.value })}
          />
          <TextField
            label="Resource URI"
            value={value.resource}
            placeholder="Override the detected OAuth resource identifier"
            validate={validateWith(absoluteUriCheck, { optional: true })}
            onChange={(event) => update({ resource: event.target.value })}
          />
          <TextAreaField
            containerClassName="mcp-span-full"
            label="OAuth scopes"
            rows={2}
            placeholder="One per line, or leave blank for automatic discovery"
            disabled={value.noScope}
            value={value.noScope ? "" : value.scopes}
            onChange={(event) => update({ scopes: event.target.value })}
          />
        </div>
        <SecretRows
          headers
          synced={syncedHeaders}
          rows={value.headers}
          onChange={(headers) => update({ headers })}
        />
        {(value.clientSecret || value.headers.length > 0) && (
          <p className="help">
            Docker keeps client and header secrets after removal. Existing secrets won’t be
            overwritten.
          </p>
        )}
      </div>
    </details>
  );
}
