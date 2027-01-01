import { useState } from "react";
import { Button } from "../../common/components/Button";
import {
  Dialog,
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../common/components/Dialog";
import { ErrorBanner } from "../../common/components/ErrorBanner";
import { SelectField } from "../../common/components/SelectField";
import { TextAreaField } from "../../common/components/TextAreaField";
import { validateWith } from "../../common/lib/validation";
import { defaultWindow, parseOverrides, scenarios } from "./overrides";
import "./Controls.css";

function overridesProblem(value: string): string | null {
  try {
    parseOverrides(value);
    return null;
  } catch (failure) {
    return failure instanceof Error ? failure.message : String(failure);
  }
}

type ControlsProps = { scenario: string; windowLabel: string; overrides: string };

const windows = ["main", "setup", "splash"] as const;

/** Hash-only URL changes are in-page navigation, so write the URL and reload. */
function navigate(url: URL) {
  window.history.replaceState(window.history.state, "", url);
  window.location.reload();
}

export function Controls({ scenario, windowLabel, overrides }: ControlsProps) {
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState(scenario);
  const [windowChoice, setWindowChoice] = useState(windowLabel);
  const [text, setText] = useState(overrides);
  const [error, setError] = useState<string | null>(null);

  const apply = () => {
    let parsed: ReturnType<typeof parseOverrides>;
    try {
      parsed = parseOverrides(text);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      return;
    }

    const url = new URL(window.location.href);
    url.searchParams.set("testing", preset);
    if (windowChoice) url.searchParams.set("window", windowChoice);
    else url.searchParams.delete("window");
    url.hash = Object.keys(parsed).length
      ? `overrides=${encodeURIComponent(JSON.stringify(parsed))}`
      : "";
    navigate(url);
  };

  const reset = () => {
    const url = new URL(window.location.href);
    url.search = "?testing=ready";
    url.hash = "";
    navigate(url);
  };

  return (
    <>
      <button
        type="button"
        className="testing-mode-trigger"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Testing mode
      </button>
      {open && (
        <Dialog
          className="testing-dialog"
          aria-label="Testing mode"
          onClose={() => setOpen(false)}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              apply();
            }}
          >
            <DialogHeader>
              <DialogTitle>Testing mode</DialogTitle>
              <DialogClose floating label="Close testing mode" />
            </DialogHeader>

          <div className="fields">
            <SelectField
              label="Preset"
              value={preset}
              onChange={(event) => setPreset(event.target.value)}
            >
              {scenarios.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </SelectField>
            <SelectField
              label="Window"
              value={windowChoice}
              onChange={(event) => setWindowChoice(event.target.value)}
            >
              <option value="">Preset default ({defaultWindow(preset)})</option>
              {windows.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </SelectField>
          </div>

          <TextAreaField
            label="Command overrides"
            value={text}
            rows={3}
            maxRows={12}
            autoGrow
            mono
            spellCheck={false}
            placeholder='{"sandboxes": { "result": [] }}'
            validate={validateWith(overridesProblem)}
            onChange={(event) => {
              setText(event.target.value);
              setError(null);
            }}
          />
          <p className="help">
            Use synthetic data only. For each command, set <code>result</code>, an{" "}
            <code>error</code> message, or <code>pending: true</code>. Applying reloads the page and
            resets in-memory changes.
          </p>

          {error && (
            <ErrorBanner title="Invalid command overrides.">
              <p>{error}</p>
            </ErrorBanner>
          )}

            <DialogFooter>
              <Button onClick={reset}>
                Reset
              </Button>
              <Button type="submit" variant="primary">
                Apply and reload
              </Button>
            </DialogFooter>
          </form>
        </Dialog>
      )}
    </>
  );
}
