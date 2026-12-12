/**
 * A custom-location template lives outside Sandy's library. Deleting it must
 * ask the user to locate the file again instead of trusting the recorded path.
 */

import { afterAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import type { SavedTemplate } from "../domain/templates";
import { DeleteTemplateDialog } from "../features/templates/components/DeleteTemplateDialog";
import { installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

const customTemplate: SavedTemplate = {
  id: "tpl-custom",
  name: "web-app",
  path: "/home/user/Documents/sandy/sbxenv.yaml",
  agent: "claude-code",
  workspace: "/home/user/projects/web",
  kitVersion: 3,
  content: 'schemaVersion: "1"\nname: web-app\nagent: claude-code',
  custom: true,
};

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").includes(label),
  );

const mounted: Mounted[] = [];
afterAll(() => {
  for (const instance of mounted) instance.unmount();
});

describe("custom template deletion", () => {
  it("asks for the file location and passes it to the delete command", async () => {
    const mock = installTauri();
    const picked: unknown[] = [];
    mock.handle("pick_existing_template_path", (args) => {
      picked.push(args.current);
      return customTemplate.path;
    });
    const deleted: { id: unknown; confirm: unknown }[] = [];
    mock.handle("delete_template", (args) => {
      deleted.push({ id: args.id, confirm: args.confirmPath });
    });
    let finished = false;
    mounted.push(
      mountApp(
        <DeleteTemplateDialog
          template={customTemplate}
          onDeleted={() => {
            finished = true;
          }}
          onClose={() => {}}
        />,
        mock,
      ),
    );

    await waitFor(() => document.body.innerText.includes("Delete web-app?"));
    expect(document.body.innerText).toContain("locate the file to confirm");

    const trigger = button("Locate and delete");
    expect(trigger, "no Locate and delete button").toBeDefined();
    await act(async () => {
      trigger!.click();
      await settle(50);
    });

    await waitFor(() => deleted.length === 1);
    expect(picked).toEqual([customTemplate.path]);
    expect(deleted[0]).toEqual({
      id: customTemplate.id,
      confirm: customTemplate.path,
    });
    expect(finished).toBe(true);
  }, 90_000);

  it("keeps the template when the location is not confirmed", async () => {
    const mock = installTauri();
    mock.handle("pick_existing_template_path", () => null);
    let called = false;
    mock.handle("delete_template", () => {
      called = true;
    });
    mounted.push(
      mountApp(
        <DeleteTemplateDialog template={customTemplate} onDeleted={() => {}} onClose={() => {}} />,
        mock,
      ),
    );

    await waitFor(() => document.body.innerText.includes("Delete web-app?"));
    const trigger = button("Locate and delete");
    expect(trigger, "no Locate and delete button").toBeDefined();
    await act(async () => {
      trigger!.click();
      await settle(50);
    });

    await waitFor(() => document.body.innerText.includes("was not confirmed"));
    expect(called).toBe(false);
    expect(document.body.innerText).toContain("Delete web-app?");
  }, 90_000);
});
