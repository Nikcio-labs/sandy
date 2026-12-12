import { createRoot } from "react-dom/client";
import { defaultHandlers } from "../fixtures";
import { installTauriMock } from "../tauri-mock";
import { Controls } from "./Controls";
import {
  applyOverrides,
  defaultWindow,
  parseOverrides,
  scenarios,
  validateOverrides,
} from "./overrides";
import { sandboxHandlers } from "./sandboxes";
import { workflowHandlers } from "./workflows";

async function start() {
  if ("__TAURI_INTERNALS__" in window) {
    throw new Error("Open testing mode in a standalone browser.");
  }
  const params = new URLSearchParams(location.search);
  const preset = params.get("testing") || "ready";
  const scenario = scenarios.find((name) => name === preset);
  if (!scenario) throw new Error(`Choose a testing scenario: ${scenarios.join(", ")}.`);
  const windowLabel = params.get("window") || "";
  const label = windowLabel || defaultWindow(scenario);
  if (!["main", "setup", "splash"].includes(label)) throw new Error("Unknown testing window.");
  const overrides = new URLSearchParams(location.hash.slice(1)).get("overrides") ?? "";
  const calls: string[] = [];
  const mock = installTauriMock(label, (command) => calls.push(command));
  for (const [command, handler] of Object.entries(defaultHandlers)) mock.handle(command, handler);
  const sandboxes = sandboxHandlers(mock, scenario);
  workflowHandlers(mock, sandboxes);
  // A browser tab shares one bridge and one React root across the setup handoff.
  mock.handle("open_setup_window", () => renderWindow("setup"));
  mock.handle("reveal_main", () => renderWindow("main"));
  if (scenario === "error") {
    mock.handle("sandboxes", () => {
      throw new Error("Could not reach the sandbox daemon.");
    });
  }
  const baseline = new Map(mock.handlers);
  function setOverrides(value: unknown) {
    const replies = validateOverrides(value);
    mock.handlers.clear();
    for (const [command, handler] of baseline) mock.handle(command, handler);
    applyOverrides(mock, replies);
  }
  applyOverrides(mock, parseOverrides(overrides));
  Object.assign(window, { sandyTesting: { scenario, calls, setOverrides } });
  // Pasting a different fixture URL can be a same-document navigation.
  window.addEventListener("hashchange", () => location.reload());

  // The desktop entry reads the window label as soon as its module evaluates.
  const { renderWindow } = await import("../../main");
  createRoot(document.body.appendChild(document.createElement("div"))).render(
    <Controls scenario={scenario} windowLabel={windowLabel} overrides={overrides} />,
  );
}

void start().catch((error: unknown) => {
  document.body.textContent = `Testing mode failed: ${String(error)} `;
  const reset = document.createElement("a");
  reset.href = "?testing=ready";
  reset.textContent = "Reset testing mode";
  document.body.append(reset);
});
