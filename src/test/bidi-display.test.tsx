/**
 * Provider and CLI strings are untrusted display data. Unicode bidi controls
 * must not reorder them into an innocent-looking name, and two providers'
 * otherwise identical kits must stay visually distinguishable.
 */

import { afterAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import type { KitOptionDto, ProviderDto } from "../domain/ipc/catalog";
import CreatePage from "../features/create/components/CreatePage";
import { SandboxesPage } from "../features/dashboard";
import { LaunchConsole } from "../common/components/LaunchConsole";
import { installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

const RLO = "\u202E";

const provider = (id: string, label: string): ProviderDto => ({
  id,
  label,
  kind: "github",
  repository: `team/${id}`,
  reference: "",
  enabled: true,
});

const agent = (providerId: string, name: string, id = `${providerId}:${name}`): KitOptionDto => ({
  id,
  name,
  description: "Anthropic's Claude Code agent with the Docker sandbox toolchain.",
  source: `git+https://github.com/team/${providerId}.git#ref=abc&dir=kits/claude-code`,
  schema_version: 2,
  kind: "agent",
  provider_id: providerId,
  required_agent: null,
  reference: "v1.2.0",
  arguments: [],
});

const accessibleName = (candidate: Element) =>
  candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    accessibleName(candidate).includes(label),
  );

const click = async (element: HTMLElement | undefined, label: string) => {
  expect(element, `no control labelled ${label}`).toBeDefined();
  await act(async () => {
    element!.click();
    await settle(50);
  });
};

const openAgentStep = async (providers: ProviderDto[], kits: KitOptionDto[]) => {
  const mock = installTauri();
  mock.handle("get_providers", () => providers);
  mock.handle("discover_kits", () => ({ kits, warnings: [] }));
  mounted.push(mountApp(<CreatePage onClose={() => {}} />, mock));
  await waitFor(() => document.querySelector(".provider-list") !== null);
  await click(button("Next"), "Next");
  await waitFor(() => document.querySelector('.option input[type="radio"]') !== null);
};

const titles = () =>
  [...document.querySelectorAll(".options .option-title strong")].map(
    (element) => element.textContent,
  );

const mounted: Mounted[] = [];
afterAll(() => {
  for (const instance of mounted) instance.unmount();
});

describe("untrusted display strings", () => {
  it("shows a bidi kit name as a visible escape instead of reversing it", async () => {
    await openAgentStep(
      [provider("official", "Official kits")],
      [
        agent("official", "Claude Code", "official:claude"),
        agent("official", `${RLO}edoC edualC`, "official:bidi"),
      ],
    );

    expect(titles()).toEqual(["Claude Code", "[U+202E]edoC edualC"]);
    expect(document.body.textContent).not.toContain(RLO);
    // The raw id still drives selection and keys.
    expect(document.querySelector('input[value="official:bidi"]')).not.toBeNull();
  }, 90_000);

  it("attributes each kit to its provider so identical cards stay distinct", async () => {
    await openAgentStep(
      [provider("official", "Official kits"), provider("third-party", "Third-party kits")],
      [
        agent("official", "Claude Code", "official:claude"),
        agent("third-party", "Claude Code", "third-party:claude"),
      ],
    );

    const cards = [...document.querySelectorAll(".options .option")].map((card) =>
      card.textContent?.replace(/\s+/g, " ").trim(),
    );
    expect(cards).toHaveLength(2);
    expect(new Set(cards).size).toBe(2);
    expect(document.body.textContent).toContain("Official kits");
    expect(document.body.textContent).toContain("Third-party kits");
  }, 90_000);

  it("shows bidi sandbox names as visible escapes in the dashboard list", async () => {
    const mock = installTauri();
    mock.handle("sandboxes", () => [
      { name: "web", state: "running", agent: "claude-code", workspace: "~/projects/web" },
      { name: `${RLO}bew`, state: "running", agent: "claude-code", workspace: "~/projects/web" },
    ]);
    mounted.push(
      mountApp(
        <SandboxesPage
          status={{ sbxInstalled: true, signedIn: true, imagePasteOn: true, sshSetUp: true }}
          onCreate={() => {}}
          onCount={() => {}}
        />,
        mock,
      ),
    );

    await waitFor(() => document.querySelector(".rows .rowname") !== null);
    const names = [...document.querySelectorAll(".rows .rowname")].map(
      (element) => element.textContent,
    );
    expect(names).toEqual(["web", "[U+202E]bew"]);
    expect(document.body.textContent).not.toContain(RLO);
  }, 90_000);

  it("neutralizes bidi controls in launch console output", async () => {
    const mock = installTauri();
    mounted.push(
      mountApp(
        <LaunchConsole lines={[`pulling image for ${RLO}bew`, "done"]} />,
        mock,
      ),
    );

    await waitFor(() => document.querySelector(".console") !== null);
    const console = document.querySelector<HTMLPreElement>(".console");
    expect(console?.textContent).toContain("[U+202E]bew");
    expect(console?.textContent).toContain("done");
    expect(console?.textContent).not.toContain(RLO);
  }, 90_000);
});
