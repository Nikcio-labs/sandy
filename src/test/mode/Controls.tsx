import { useRef, useState } from "react";
import { ErrorBanner } from "../../common/components/ErrorBanner";
import Icon from "../../common/components/Icon";
import { defaultWindow, parseOverrides, scenarios } from "./overrides";
import "./Controls.css";

type ControlsProps = { scenario: string; windowLabel: string; overrides: string };

const windows = ["main", "setup", "splash"] as const;

/** Hash-only URL changes are in-page navigation, so write the URL and reload. */
function navigate(url: URL) {
  window.history.replaceState(window.history.state, "", url);
  window.location.reload();
}

export function Controls({ scenario, windowLabel, overrides }: ControlsProps) {
  const dialog = useRef<HTMLDialogElement>(null);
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
        onClick={() => dialog.current?.showModal()}
      >
        Testing mode
      </button>
      <dialog ref={dialog} className="appdialog testing-dialog" aria-label="Testing mode">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            apply();
          }}
        >
          <div className="sectionhead">
            <h2>Testing mode</h2>
            <button
              type="button"
              className="iconbtn dialogclose"
              aria-label="Close testing mode"
              onClick={() => dialog.current?.close()}
            >
              <Icon name="close" size={20} />
            </button>
          </div>

          <div className="fields">
            <label className="field">
              Preset
              <select value={preset} onChange={(event) => setPreset(event.target.value)}>
                {scenarios.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Window
              <select
                value={windowChoice}
                onChange={(event) => setWindowChoice(event.target.value)}
              >
                <option value="">Preset default ({defaultWindow(preset)})</option>
                {windows.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="field">
            Command overrides
            <textarea
              value={text}
              aria-invalid={error ? true : undefined}
              spellCheck={false}
              placeholder='{"sandboxes": { "result": [] }}'
              onChange={(event) => {
                setText(event.target.value);
                setError(null);
              }}
            />
          </label>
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

          <div className="actionbar end">
            <button type="button" className="btn" onClick={reset}>
              Reset
            </button>
            <button type="submit" className="btn primary">
              Apply and reload
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
