import { describe, expect, it } from "vite-plus/test";
import { discoverKits, toProvider } from "../domain/catalog";
import type { KitOptionDto } from "../domain/ipc/catalog";
import { installTauriMock } from "./tauri-mock";

const kitDto: KitOptionDto = {
  id: "provider:kits/agent",
  name: "Agent",
  description: "",
  source: "git+https://github.com/team/kits.git#ref=abc123&dir=kits/agent",
  schema_version: 3,
  kind: "workload",
  provider_id: "provider",
  required_agent: null,
  reference: "v2.0.0",
  arguments: [],
};

describe("per-version discovery", () => {
  it("sends the reference without requiring a saved provider configuration", async () => {
    const mock = installTauriMock();
    let request: Record<string, unknown> | undefined;
    mock.handle("discover_kits", (args) => {
      request = args;
      return { kits: [kitDto], warnings: [] };
    });
    const provider = toProvider({
      id: "nikcio-docker-sandboxing",
      label: "nikcio/docker-sandboxing",
      kind: "github",
      repository: "nikcio/docker-sandboxing",
      reference: "",
      enabled: true,
    });

    const catalog = await discoverKits([{ ...provider, reference: "v2.0.0" }], true);

    expect(request).toMatchObject({
      refresh: true,
      providers: [{ id: "nikcio-docker-sandboxing", reference: "v2.0.0" }],
    });
    expect(catalog.kits[0].reference).toBe("v2.0.0");
  });
});
