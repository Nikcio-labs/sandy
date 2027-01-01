import type { StoryObj } from "@storybook/react-vite";
import { useEffect, useState } from "react";
import { userEvent, within } from "storybook/test";
import App from "../../../App";
import { SetupWindow } from "../../../features/setup";
import { defaultHandlers } from "../../fixtures";
import { installTauriMock, type TauriMock } from "../../tauri-mock";
import { defaultWindow, type scenarios } from "../../mode/overrides";
import { sandboxHandlers } from "../../mode/sandboxes";
import { workflowHandlers } from "../../mode/workflows";

type Preset = (typeof scenarios)[number];

export type Action =
  | string
  | RegExp
  | { role: "radio" | "checkbox"; name: RegExp }
  | { dialogAction: string }
  | { select: { name: RegExp; value: string } }
  | { project: string }
  | { fill: RegExp; value: string }
  | { reveal: string }
  | { scrollTo: string };

export function fail(command: string, message: string) {
  return (mock: TauriMock) => {
    mock.handle(command, () => {
      throw new Error(message);
    });
  };
}

export function pending(command: string) {
  return (mock: TauriMock) => {
    // Domain reads share in-flight promises across mounts. Release the read before another story starts.
    const pending = new Set<(error: Error) => void>();
    mock.handle(command, () => new Promise<never>((_, reject) => pending.add(reject)));
    return () => {
      for (const reject of pending) reject(new Error("Story unmounted"));
    };
  };
}

function StoryWindow({ mock, initial }: { mock: TauriMock; initial: "main" | "setup" }) {
  const [label, setLabel] = useState(initial);
  useEffect(() => {
    mock.handle("open_setup_window", () => setLabel("setup"));
    mock.handle("reveal_main", () => setLabel("main"));
  }, [mock]);
  return label === "setup" ? <SetupWindow /> : <App />;
}

// Use the same stateful desktop bridge as testing mode. Each story starts fresh, even when switching between two stories on the same canvas.
export function screen(
  preset: Preset,
  actions: Action[],
  ready: RegExp,
  configure?: (mock: TauriMock) => void | (() => void),
  description?: string,
  label: "main" | "setup" = defaultWindow(preset),
): StoryObj<typeof App> {
  let mock: TauriMock;
  return {
    globals: label === "setup" ? { viewport: { value: "setup" } } : {},
    ...(description ? { parameters: { docs: { description: { story: description } } } } : {}),
    beforeEach() {
      mock = installTauriMock(label);
      for (const [command, handler] of Object.entries(defaultHandlers))
        mock.handle(command, handler);
      workflowHandlers(mock, sandboxHandlers(mock, preset));
      if (preset === "error") {
        mock.handle("sandboxes", () => {
          throw new Error("Could not reach the sandbox daemon.");
        });
      }
      return configure?.(mock);
    },
    render: () => <StoryWindow mock={mock} initial={label} />,
    async play({ canvasElement }) {
      // Catalog dialogs can be portaled outside the template form and canvas.
      const canvas = within(canvasElement.ownerDocument.body);
      for (const action of actions) {
        if (typeof action === "object" && "dialogAction" in action) {
          const dialog = within(await canvas.findByRole("dialog"));
          await userEvent.click(await dialog.findByRole("button", { name: action.dialogAction }));
        } else if (typeof action === "object" && "project" in action) {
          await userEvent.type(await canvas.findByPlaceholderText("Template name"), action.project);
        } else if (typeof action === "object" && "fill" in action) {
          const field = await canvas.findByLabelText(action.fill, { selector: "input, textarea" });
          await userEvent.clear(field);
          await userEvent.type(field, action.value.replace(/[[{]/g, "$&$&"));
        } else if (typeof action === "object" && "select" in action) {
          const combobox = await canvas.findByRole("combobox", { name: action.select.name });
          await userEvent.click(combobox);
          const option = await canvas.findByRole("option", { name: action.select.value });
          await userEvent.click(option);
        } else if (typeof action === "object" && "reveal" in action) {
          await userEvent.click(await canvas.findByText(action.reveal));
        } else if (typeof action === "object" && "scrollTo" in action) {
          (await canvas.findByText(action.scrollTo)).scrollIntoView({ block: "center" });
        } else {
          const { role, name } =
            typeof action === "object" && "role" in action
              ? action
              : { role: "button", name: action };
          const target = await canvas.findByRole(role, { name });
          await userEvent.click(target.closest("label") ?? target);
        }
      }
      await canvas.findAllByText(ready);
    },
  };
}

export const compact = { viewport: { value: "compact" } };
