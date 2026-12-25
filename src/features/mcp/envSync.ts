import type { McpEnvVar } from "../../domain/mcp";
import { invalid, neutral, valid, type FieldValidation } from "../../common/lib/validation";

export type SecretRow = McpEnvVar & { id: number };

export function secretRowValueValidation(key: string, value: string): FieldValidation {
  if (!key.trim()) return neutral();
  return value.trim() ? valid() : invalid("Enter a value, or remove this row.");
}

const sameKey = (left: string, right: string) =>
  left.trim().toUpperCase() === right.trim().toUpperCase();

export function nextRowId(rows: SecretRow[]): number {
  return rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;
}

export function getRowValue(rows: SecretRow[], key: string): string {
  return rows.find((row) => sameKey(row.key, key))?.value ?? "";
}

/** Keep a catalog-managed setting in sync with the Advanced rows list. Updates the first matching row in place to preserve row identity and order, appends when newly set, and removes the row when cleared. */
export function setRowValue(rows: SecretRow[], key: string, value: string): SecretRow[] {
  const index = rows.findIndex((row) => sameKey(row.key, key));
  if (!value) {
    if (index < 0) return rows;
    return rows.filter((_, i) => i !== index);
  }
  if (index >= 0) {
    return rows.map((row, i) => (i === index ? { ...row, key, value } : row));
  }
  return [...rows, { id: nextRowId(rows), key, value }];
}

export function removeRowKeys(rows: SecretRow[], keys: readonly string[]): SecretRow[] {
  const targets = new Set(keys.map((key) => key.trim().toUpperCase()));
  return rows.filter((row) => !targets.has(row.key.trim().toUpperCase()));
}

export function encodeAzurePat(email: string, token: string): string {
  const bytes = new TextEncoder().encode(`${email.trim()}:${token.trim()}`);
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
}

export function decodeAzurePat(encoded: string): { email: string; token: string } | null {
  try {
    const binary = atob(encoded.trim());
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const separator = decoded.indexOf(":");
    if (separator < 0) return null;
    return { email: decoded.slice(0, separator), token: decoded.slice(separator + 1) };
  } catch {
    return null;
  }
}

export function getTokenFromHeaders(headers: SecretRow[], prefix: string): string {
  const value = getRowValue(headers, "Authorization");
  const expected = `${prefix} `;
  return value.startsWith(expected) ? value.slice(expected.length) : "";
}

export function setTokenInHeaders(headers: SecretRow[], prefix: string, token: string): SecretRow[] {
  return setRowValue(headers, "Authorization", token ? `${prefix} ${token}` : "");
}
