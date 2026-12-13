/**
 * Editing a template saved before kit references existed must still name the
 * release when discovery resolves the same pinned commit.
 */

import { afterAll, describe, expect, it } from "vite-plus/test";
import CreatePage from "../features/create/components/CreatePage";
import {
  latestProviderReference,
  providerCatalog,
  providerCommits,
  templateDetailsResponse,
  templatesResponse,
} from "./fixtures";
import { installTauri, mountApp, type Mounted } from "./mount";
import { waitFor } from "./wait";

const mounted: Mounted[] = [];
afterAll(() => {
  for (const instance of mounted) instance.unmount();
});

describe("editing a template with legacy kit metadata", () => {
  it("shows the discovered release instead of the pinned commit", async () => {
    const mock = installTauri();
    const template = templatesResponse[0];
    const details = templateDetailsResponse(template);
    const discovered = providerCatalog(latestProviderReference);
    const mixins = discovered.kits
      .filter(
        (kit) =>
          kit.kind === "mixin" &&
          kit.schema_version === details.agent.schema_version &&
          ["github-cli", "node"].includes(kit.name),
      )
      .map((kit) => ({ ...kit, reference: null }));

    mock.handle("read_template_details", () => ({
      ...details,
      mixins,
      arguments: {},
    }));
    mounted.push(mountApp(<CreatePage templateId={template.id} onClose={() => {}} />, mock));

    await waitFor(
      () =>
        document.querySelector<HTMLSelectElement>(
          'select[aria-label="Node.js / PNPM version"]',
        )?.value ===
        latestProviderReference,
    );
    const commit = providerCommits[latestProviderReference].slice(0, 7);
    expect(document.body.innerText).not.toContain(`commit ${commit}`);
  }, 90_000);
});
