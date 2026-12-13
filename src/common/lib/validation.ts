import { RE2JS } from "re2js";

/**
 * Shared validation vocabulary for form fields.
 *
 * A field validator receives the current value and returns a state plus an
 * optional message. Errors are plain strings because the same rules also guard
 * submit-time CLI calls; the field components only decide when to show them.
 */

export type FieldState = "neutral" | "valid" | "invalid";

export type FieldValidation = {
  state: FieldState;
  message?: string;
};

export type FieldValidator = (value: string) => FieldValidation;

export const neutral = (): FieldValidation => ({ state: "neutral" });
export const valid = (message?: string): FieldValidation => ({ state: "valid", message });
export const invalid = (message: string): FieldValidation => ({ state: "invalid", message });

/** Turn a `<input>`-style `required` rule into a live validation result. */
export function requiredValue(value: string, message = "Enter a value."): FieldValidation {
  return value.trim() ? valid() : invalid(message);
}

/**
 * Wrap a validator that returns an error message or null. Blank values can be
 * left neutral for optional fields so an untouched form is not covered in
 * errors.
 */
export function validateWith(
  check: (value: string) => string | null,
  options: { optional?: boolean } = {},
): FieldValidator {
  return (value) => {
    if (options.optional && !value.trim()) return neutral();
    const message = check(value);
    return message ? invalid(message) : valid();
  };
}

/** Report the first failing rule, or valid when every rule passes. */
export function combineValidators(...validators: FieldValidator[]): FieldValidator {
  return (value) => {
    for (const validator of validators) {
      const result = validator(value);
      if (result.state === "invalid") return result;
    }
    return valid();
  };
}

export function urlCheck(value: string, subject = "a URL"): string | null {
  if (!value) return `Enter ${subject}.`;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return "Enter a complete URL starting with http:// or https://.";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return "Use a URL starting with http:// or https://.";
  }
  if (parsed.username || parsed.password) {
    return "The URL cannot include a username or password.";
  }
  return null;
}

/** An OAuth resource/audience URI: absolute, with a host, and no fragment. */
export function absoluteUriCheck(value: string): string | null {
  if (!URL.canParse(value) || !new URL(value).host) {
    return "Enter an absolute URI, such as https://api.example.com/.";
  }
  if (value.includes("#")) return "Remove the fragment (#…) from this URI.";
  return null;
}

export function portCheck(value: string): string | null {
  if (!/^[1-9]\d{0,4}$/.test(value) || Number(value) > 65535) {
    return "Use a port from 1 to 65535.";
  }
  return null;
}

export function integerCheck(value: string, subject = "a whole number"): string | null {
  if (!/^\d+$/.test(value)) return `Enter ${subject}.`;
  return null;
}

export function numberCheck(value: string, subject = "a number"): string | null {
  if (!Number.isFinite(Number(value))) return `Enter ${subject}.`;
  return null;
}

export function envVariableNameCheck(value: string): string | null {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    return "Use letters, numbers, and underscores; start with a letter or underscore.";
  }
  return null;
}

export function httpHeaderNameCheck(value: string): string | null {
  if (!/^[a-zA-Z0-9_-]+$/.test(value)) {
    return "Use letters, numbers, hyphens, and underscores.";
  }
  return null;
}

/** POSIX (`/…`), Windows drive (`C:\…`), or UNC (`\\…`) absolute path. */
export function absolutePathCheck(value: string, subject = "folder"): string | null {
  const trimmed = value.trim();
  if (!trimmed) return `Choose a ${subject}.`;
  if (!/^(\/|\\\\|[a-zA-Z]:[\\/])/.test(trimmed)) return `Enter an absolute ${subject} path.`;
  return null;
}

export function cliNameCheck(value: string, subject = "name"): string | null {
  const trimmed = value.trim();
  if (!trimmed) return `Enter a ${subject}.`;
  if (!/^[a-zA-Z0-9]/.test(trimmed)) return "Start with a letter or number.";
  if (!/^[a-zA-Z0-9_.-]+$/.test(trimmed)) {
    return "Use only letters, numbers, dots, underscores, or hyphens.";
  }
  return null;
}

type WholeValuePattern = { test: (value: string) => boolean };

// Several views validate the same kit on each edit. Retain only a small set of
// compiled expressions, including failures, never the user's input.
const patterns = new Map<string, WholeValuePattern | null>();
const encoder = new TextEncoder();

/** Match provider expressions without running a backtracking RegExp on the UI thread. */
export function wholeValuePattern(pattern: string): WholeValuePattern | null {
  const cached = patterns.get(pattern);
  if (cached !== undefined) return cached;
  // Keep the compilation budget in sync with native template validation.
  if (pattern.length > 4096 || encoder.encode(pattern).length > 4096) return null;
  let result: WholeValuePattern | null;
  try {
    const compiled = RE2JS.compile(pattern);
    result = { test: (value) => compiled.matches(value) };
  } catch {
    result = null;
  }
  if (patterns.size >= 32) patterns.delete(patterns.keys().next().value!);
  patterns.set(pattern, result);
  return result;
}
