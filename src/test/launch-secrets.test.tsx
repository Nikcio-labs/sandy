/** Launch secrets step tests: covers Templates → Launch, Create → Save & launch, Create → Save template → Launch sandbox, Update & launch, global vs sandbox scopes, already-set secret clarity and rotation, multi-provider focus management, no-credential templates, error handling, and WCAG 2.1 AA scans. */

import { afterEach, describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { act } from "react";
import type { SavedTemplate, TemplateCredential } from "../domain/templates";
import type { SecretListDto, SecretRecordDto } from "../domain/ipc/secrets";
import type { SavedTemplateDto } from "../domain/ipc/templates";
import type { KitOptionDto } from "../domain/ipc/catalog";
import { LaunchPage } from "../features/templates/components/LaunchPage";
import CreatePage from "../features/create/components/CreatePage";
import { BUILTIN_AGENT_CREDENTIALS } from "./fixtureCatalog";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { runAxe, formatViolations } from "./axe";
import { settle, waitFor } from "./wait";

let mounted: Mounted | null = null;

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

const cred = (
  service: string,
  overrides: Partial<TemplateCredential> = {},
): TemplateCredential => ({
  service,
  label: null,
  description: `${service} API key`,
  required: false,
  envVar: `${service.toUpperCase()}_API_KEY`,
  supportsOauth: false,
  sources: ["claude"],
  fromMixin: false,
  definedInTemplate: false,
  ...overrides,
});

const baseTemplate: SavedTemplate = {
  id: "tpl-secrets",
  name: "zeldoc-app",
  path: "/home/user/.local/share/sandy/templates/zeldoc-app.yaml",
  agent: "opencode",
  workspace: "/home/user/projects/app",
  workspaceClone: false,
  additionalWorkspaces: [],
  kitVersion: 3,
  content: 'schemaVersion: "1"\nname: zeldoc-app\nagent: opencode\n',
  credentials: [
    cred("zeldoc", {
      label: "Zeldoc API",
      description: "Zeldoc.ai API key for AI model access.",
      required: true,
      sources: ["Zeldoc.ai provider"],
      fromMixin: true,
    }),
  ],
};

const emptySecrets = (): SecretListDto => ({
  secrets: [],
  customSecrets: [],
  shadowedServices: [],
  envOnlyCount: 0,
});

const findButton = (label: string) => {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>("button")];
  const exact = buttons.find(
    (candidate) =>
      (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").trim() === label,
  );
  return (
    exact ??
    buttons.find((candidate) =>
      (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").includes(label),
    )
  );
};

const clickButton = async (label: string) => {
  await waitFor(() => {
    const button = findButton(label);
    return button !== undefined && !button.disabled;
  });
  const button = findButton(label)!;
  await act(async () => {
    button.click();
    await settle(40);
  });
};

const setInput = async (input: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(20);
  });
};

describe("LaunchPage secrets step", () => {
  it("focuses missing required secrets, stores sandbox-scoped value before launch, and passes axe", async () => {
    await desktopViewport();
    const mock = installTauri();
    const events: string[] = [];
    const savedSecrets: Array<Record<string, unknown>> = [];

    mock.handle("sandboxes", () => []);
    mock.handle("list_secrets", () => emptySecrets());
    mock.handle("set_secret", (args) => {
      events.push(`set_secret:${String(args.scope)}:${String(args.name)}`);
      savedSecrets.push(args);
      return "Stored";
    });
    mock.handle("launch_template", (args) => {
      events.push(`launch_template:${String(args.name)}`);
      return { resumed: false, summary: `Created ${String(args.name)}` };
    });

    mounted = mountApp(
      <LaunchPage template={baseTemplate} onLaunched={() => {}} onClose={() => {}} />,
      mock,
    );

    // Step 1 shows Details + Secrets progression and advances on Continue to secrets.
    await waitFor(() => findButton("Continue to secrets") !== undefined);
    expect(document.querySelector(".launch-steps-bar")).not.toBeNull();
    await clickButton("Continue to secrets");

    // Step 2 expands the missing required secret and focuses its input.
    await waitFor(() => document.querySelector<HTMLInputElement>('input[id*="-secret-zeldoc"]') !== null);
    const secretInput = document.querySelector<HTMLInputElement>('input[id*="-secret-zeldoc"]')!;
    expect(document.activeElement).toBe(secretInput);
    expect(document.body.textContent).toContain("Required secrets");
    expect(document.body.textContent).toContain("This sandbox (zeldoc-app)");

    const violations = await runAxe("launch secrets required step");
    expect(violations, formatViolations(violations)).toEqual([]);

    await setInput(secretInput, "zd-live-token-123");
    expect(document.body.textContent).toContain("Will save on launch");

    await clickButton("Launch sandbox");
    await waitFor(() => document.body.textContent?.includes("Sandbox launched") ?? false);

    // Secret must be saved BEFORE launch_template runs, scoped to the sandbox.
    expect(events).toEqual([
      "set_secret:zeldoc-app:zeldoc",
      "launch_template:zeldoc-app",
    ]);
    expect(savedSecrets[0]).toMatchObject({
      secretType: "service",
      scope: "zeldoc-app",
      name: "zeldoc",
      value: "zd-live-token-123",
    });
  }, 60_000);

  it("keeps scope controls and header subtitle within the card for a long sandbox name", async () => {
    const mock = installTauri();
    const longName = "a".repeat(128);

    mock.handle("sandboxes", () => []);
    mock.handle("list_secrets", () => emptySecrets());
    mock.handle("launch_template", () => ({ resumed: false, summary: "Created" }));

    mounted = mountApp(
      <LaunchPage
        template={{
          ...baseTemplate,
          credentials: [cred("zeldoc", { label: "Zeldoc API", required: false })],
        }}
        onLaunched={() => {}}
        onClose={() => {}}
      />,
      mock,
    );

    await waitFor(() => findButton("Continue to secrets") !== undefined);
    const nameInput = document.querySelector<HTMLInputElement>('input[id*="-launch-name"]')!;
    await setInput(nameInput, longName);
    await clickButton("Continue to secrets");
    await waitFor(() => findButton("Set value") !== undefined);
    await clickButton("Set value");
    await waitFor(() => document.querySelector(".launch-secret-scope label") !== null);

    const labels = [...document.querySelectorAll<HTMLElement>(".launch-secret-scope label")];
    expect(labels).toHaveLength(2);
    expect(labels[0].textContent).toContain(`This sandbox (${longName})`);
    expect(labels[1].textContent).toContain("Global (all sandboxes)");

    const radios = [
      ...document.querySelectorAll<HTMLInputElement>('.launch-secret-scope input[type="radio"]'),
    ];
    expect(radios).toHaveLength(2);
    expect(radios[0].checked).toBe(true);
    await act(async () => {
      radios[1].click();
      await settle(20);
    });
    expect(radios[1].checked).toBe(true);
    await act(async () => {
      radios[0].click();
      await settle(20);
    });
    expect(radios[0].checked).toBe(true);

    for (const [width, height] of [
      [600, 480],
      [1280, 820],
    ]) {
      await page.viewport(width, height);
      await act(async () => {
        await settle(20);
      });

      const card = document.querySelector<HTMLElement>(".launch-secret-card")!;
      const stage = document.querySelector<HTMLElement>(".launch-stage")!;
      const secrets = document.querySelector<HTMLElement>(".launch-secrets")!;
      const subtitle = document.querySelector<HTMLElement>(".panehead-subtitle")!;
      expect(stage.scrollWidth).toBeLessThanOrEqual(stage.clientWidth + 1);
      expect(secrets.scrollWidth).toBeLessThanOrEqual(secrets.clientWidth + 1);
      expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
      expect(subtitle.scrollWidth).toBeLessThanOrEqual(subtitle.clientWidth + 1);
      expect(subtitle.textContent).toContain(longName);

      const cardRect = card.getBoundingClientRect();
      for (const label of labels) {
        const rect = label.getBoundingClientRect();
        expect(rect.left).toBeGreaterThanOrEqual(cardRect.left - 0.5);
        expect(rect.right).toBeLessThanOrEqual(cardRect.right + 0.5);
        expect(rect.left).toBeGreaterThanOrEqual(0);
        expect(rect.right).toBeLessThanOrEqual(width + 0.5);
        const radioRect = label.querySelector<HTMLInputElement>('input[type="radio"]')!.getBoundingClientRect();
        expect(radioRect.width).toBeGreaterThan(0);
        expect(radioRect.left).toBeGreaterThanOrEqual(0);
        expect(radioRect.right).toBeLessThanOrEqual(width + 0.5);
      }
    }
    await desktopViewport();
  }, 60_000);

  it("shows already-set global secrets clearly and allows overriding for this sandbox without rotating global", async () => {
    await desktopViewport();
    const mock = installTauri();
    const calls: Array<Record<string, unknown>> = [];

    mock.handle("sandboxes", () => []);
    mock.handle("list_secrets", (): SecretListDto => ({
      secrets: [
        {
          scope: "global",
          scopeKind: "global",
          type: "service",
          name: "anthropic",
          secret: "sk-ant****",
        },
      ],
      customSecrets: [],
      shadowedServices: [],
      envOnlyCount: 0,
    }));
    mock.handle("set_secret", (args) => {
      calls.push(args);
      return "Stored";
    });
    mock.handle("launch_template", () => ({ resumed: false, summary: "Created" }));

    const claudeTemplate: SavedTemplate = {
      ...baseTemplate,
      name: "claude-box",
      agent: "claude",
      credentials: [
        cred("anthropic", {
          label: "Anthropic access",
          description: "Anthropic API access (API key or claude.ai OAuth)",
          required: false,
          supportsOauth: true,
          sources: ["claude"],
        }),
      ],
    };

    mounted = mountApp(
      <LaunchPage template={claudeTemplate} onLaunched={() => {}} onClose={() => {}} />,
      mock,
    );

    await clickButton("Continue to secrets");
    await waitFor(() => document.body.textContent?.includes("Already configured") ?? false);

    // Global secret is clearly marked ready with NO open password input.
    expect(document.body.textContent).toContain("sk-ant****");
    expect(document.body.textContent).toContain("Using global secret");
    expect(document.querySelector('input[type="password"]')).toBeNull();

    // User can opt into a sandbox-specific override on launch.
    await clickButton("Set for this sandbox");
    const input = document.querySelector<HTMLInputElement>('input[id*="-secret-anthropic"]')!;
    expect(input).not.toBeNull();
    expect(document.activeElement).toBe(input);
    expect(document.body.textContent).toContain("Sets a dedicated value for claude-box");

    const violations = await runAxe("launch secrets global override editor");
    expect(violations, formatViolations(violations)).toEqual([]);

    await setInput(input, "sk-sandbox-override");
    await clickButton("Launch sandbox");
    await waitFor(() => document.body.textContent?.includes("Sandbox launched") ?? false);

    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      secretType: "service",
      scope: "claude-box",
      name: "anthropic",
      value: "sk-sandbox-override",
    });
  }, 60_000);

  it("keeps sandbox-scoped secrets collapsed by default and only rotates when explicitly requested", async () => {
    const mock = installTauri();
    let setCalls = 0;

    mock.handle("sandboxes", () => []);
    mock.handle("list_secrets", (): SecretListDto => ({
      secrets: [
        {
          scope: "global",
          scopeKind: "global",
          type: "service",
          name: "zeldoc",
          secret: "global****",
        },
        {
          scope: "zeldoc-app",
          scopeKind: "sandbox",
          type: "service",
          name: "zeldoc",
          secret: "box****",
        },
      ],
      customSecrets: [],
      shadowedServices: [],
      envOnlyCount: 0,
    }));
    mock.handle("set_secret", () => {
      setCalls += 1;
      return "Stored";
    });
    mock.handle("launch_template", () => ({ resumed: false, summary: "Created" }));

    mounted = mountApp(
      <LaunchPage template={baseTemplate} onLaunched={() => {}} onClose={() => {}} />,
      mock,
    );

    await clickButton("Continue to secrets");
    await waitFor(() => document.body.textContent?.includes("Already configured") ?? false);

    expect(document.body.textContent).toContain("Already set for zeldoc-app (box****)");
    expect(document.body.textContent).toContain("overrides global secret");
    expect(document.querySelector('input[type="password"]')).toBeNull();

    // Opening Rotate shows the caution note; Cancel backs out without rotating.
    await clickButton("Rotate");
    expect(document.body.textContent).toContain("Only enter a new value if you want to rotate it");
    expect(document.querySelector('input[id*="-secret-zeldoc"]')).not.toBeNull();
    await clickButton("Cancel");
    expect(document.querySelector('input[id*="-secret-zeldoc"]')).toBeNull();

    // Launching without rotating never calls set_secret.
    await clickButton("Launch sandbox");
    await waitFor(() => document.body.textContent?.includes("Sandbox launched") ?? false);
    expect(setCalls).toBe(0);
  }, 60_000);

  it("collapses secondary optional workload credentials when a required secret needs focus", async () => {
    const mock = installTauri();
    mock.handle("sandboxes", () => []);
    mock.handle("list_secrets", () => emptySecrets());
    mock.handle("launch_template", () => ({ resumed: false, summary: "Created" }));

    const opencodeCreds: TemplateCredential[] = [
      cred("zeldoc", {
        label: "Zeldoc API",
        required: true,
        sources: ["Zeldoc.ai provider"],
        fromMixin: true,
      }),
      ...(BUILTIN_AGENT_CREDENTIALS.opencode ?? []).map((entry) =>
        cred(entry.service, {
          description: entry.description ?? "",
          required: false,
          envVar: entry.env_var ?? null,
          supportsOauth: Boolean(entry.supports_oauth),
          sources: ["opencode"],
          fromMixin: false,
        }),
      ),
    ];

    mounted = mountApp(
      <LaunchPage
        template={{ ...baseTemplate, credentials: opencodeCreds }}
        onLaunched={() => {}}
        onClose={() => {}}
      />,
      mock,
    );

    await clickButton("Continue to secrets");
    await waitFor(() => document.querySelector('input[id*="-secret-zeldoc"]') !== null);

    // Only the required input is expanded; the 7 optional workload secrets sit in a collapsed disclosure so focus and attention stay on zeldoc.
    expect(document.querySelectorAll('input[type="password"]')).toHaveLength(1);
    const disclosure = document.querySelector<HTMLDetailsElement>("details.launch-secrets-more");
    expect(disclosure).not.toBeNull();
    expect(disclosure!.open).toBe(false);
    expect(disclosure!.querySelector("summary")?.textContent).toContain("Optional secrets");
    expect(disclosure!.querySelector("summary")?.textContent).toContain("7");
  }, 60_000);

  it("skips the secrets step completely when no credentials are defined for the template", async () => {
    const mock = installTauri();
    let launchCalls = 0;
    mock.handle("sandboxes", () => []);
    mock.handle("launch_template", () => {
      launchCalls += 1;
      return { resumed: false, summary: "Created" };
    });

    const plainShell: SavedTemplate = {
      ...baseTemplate,
      name: "plain-shell",
      agent: "shell",
      workspace: "",
      credentials: [],
    };

    mounted = mountApp(
      <LaunchPage template={plainShell} onLaunched={() => {}} onClose={() => {}} />,
      mock,
    );

    await waitFor(() => findButton("Launch sandbox") !== undefined && !findButton("Launch sandbox")!.disabled);
    expect(document.querySelector(".launch-steps-bar")).toBeNull();
    expect(findButton("Continue to secrets")).toBeUndefined();

    await clickButton("Launch sandbox");
    await waitFor(() => document.body.textContent?.includes("Sandbox launched") ?? false);
    expect(launchCalls).toBe(1);
  }, 60_000);

  it("stops before launch_template if saving a secret fails and keeps unsaved input for retry", async () => {
    const mock = installTauri();
    let shouldFail = true;
    let launchCalls = 0;
    const stored: SecretRecordDto[] = [];

    mock.handle("sandboxes", () => []);
    mock.handle("list_secrets", (): SecretListDto => ({
      secrets: [...stored],
      customSecrets: [],
      shadowedServices: [],
      envOnlyCount: 0,
    }));
    mock.handle("set_secret", (args) => {
      if (shouldFail) throw new Error("keychain locked");
      stored.push({
        scope: String(args.scope),
        scopeKind: args.scope === "global" ? "global" : "sandbox",
        type: "service",
        name: String(args.name),
        secret: "(stored)",
      });
      return "Stored";
    });
    mock.handle("launch_template", () => {
      launchCalls += 1;
      return { resumed: false, summary: "Created" };
    });

    mounted = mountApp(
      <LaunchPage template={baseTemplate} onLaunched={() => {}} onClose={() => {}} />,
      mock,
    );

    await clickButton("Continue to secrets");
    await waitFor(() => document.querySelector<HTMLInputElement>('input[id*="-secret-zeldoc"]') !== null);
    const input = document.querySelector<HTMLInputElement>('input[id*="-secret-zeldoc"]')!;
    await setInput(input, "zd-secret-1");

    await clickButton("Launch sandbox");
    await waitFor(() => document.body.textContent?.includes("keychain locked") ?? false);
    expect(launchCalls).toBe(0);
    // The user does not have to retype the secret after a transient error.
    expect(document.querySelector<HTMLInputElement>('input[id*="-secret-zeldoc"]')?.value).toBe(
      "zd-secret-1",
    );

    shouldFail = false;
    await clickButton("Retry launch");
    await waitFor(() => document.body.textContent?.includes("Sandbox launched") ?? false);
    expect(launchCalls).toBe(1);
  }, 60_000);
});

describe("CreatePage launch secrets integration", () => {
  const zeldocAgent: KitOptionDto = {
    id: "builtin:claude",
    name: "claude",
    display_name: null,
    description: "Built-in claude agent (v3)",
    source: "claude",
    schema_version: 3,
    kind: "workload",
    provider_id: "builtin",
    required_agent: null,
    reference: null,
    arguments: [],
    credentials: BUILTIN_AGENT_CREDENTIALS.claude,
  };

  const savedWithCreds: SavedTemplateDto = {
    id: "tpl-new",
    name: "claude-dev",
    path: "/home/user/.local/share/sandy/templates/claude-dev.yaml",
    agent: "claude",
    workspace: "",
    kit_version: 3,
    credentials: [
      {
        service: "anthropic",
        label: "Anthropic access",
        description: "Anthropic API access",
        required: false,
        env_var: "ANTHROPIC_API_KEY",
        supports_oauth: true,
        sources: ["claude"],
        from_mixin: false,
        defined_in_template: false,
      },
    ],
    content: 'schemaVersion: "1"\nname: claude-dev\nagent: claude\n',
  };

  it("opens Configure secrets after Save & launch and saves entered secrets before launching", async () => {
    await desktopViewport();
    const mock = installTauri();
    const events: string[] = [];

    mock.handle("sandboxes", () => []);
    mock.handle("list_secrets", () => emptySecrets());
    mock.handle("get_providers", () => []);
    mock.handle("discover_kits", () => ({ kits: [zeldocAgent], warnings: [] }));
    mock.handle("read_template_details", () => ({
      template: savedWithCreds,
      agent: zeldocAgent,
      mixins: [],
      arguments: {},
    }));
    mock.handle("update_template", () => {
      events.push("update_template");
      return savedWithCreds;
    });
    mock.handle("set_secret", (args) => {
      events.push(`set_secret:${String(args.scope)}:${String(args.name)}`);
      return "Stored";
    });
    mock.handle("launch_template", () => {
      events.push("launch_template");
      return { resumed: false, summary: "Created claude-dev" };
    });

    mounted = mountApp(
      <CreatePage templateId={savedWithCreds.id} onClose={() => {}} onLaunched={() => {}} />,
      mock,
    );

    await waitFor(() => document.body.textContent?.includes("Choose an agent or workload") ?? false);
    await clickButton("Choose tools");
    await clickButton("Choose MCP servers");
    await clickButton("Review template");
    await clickButton("Update & launch");

    // Instead of launching blindly, the wizard opens Configure secrets.
    await waitFor(() => document.querySelector("h1")?.textContent === "Configure secrets");
    expect(events).toEqual(["update_template"]);

    await clickButton("Set value");
    const input = document.querySelector<HTMLInputElement>('input[id*="-secret-anthropic"]')!;
    await setInput(input, "sk-ant-wizard");
    await clickButton("Launch sandbox");

    await waitFor(() => document.body.textContent?.includes("Sandbox launched") ?? false);
    expect(events).toEqual([
      "update_template",
      "set_secret:claude-dev:anthropic",
      "launch_template",
    ]);
  }, 60_000);

  it("opens Configure secrets from FinishedPanel Launch sandbox and allows going Back", async () => {
    const mock = installTauri();
    let launched = false;

    mock.handle("sandboxes", () => []);
    mock.handle("list_secrets", () => emptySecrets());
    mock.handle("get_providers", () => []);
    mock.handle("discover_kits", () => ({ kits: [zeldocAgent], warnings: [] }));
    mock.handle("read_template_details", () => ({
      template: savedWithCreds,
      agent: zeldocAgent,
      mixins: [],
      arguments: {},
    }));
    mock.handle("update_template", () => savedWithCreds);
    mock.handle("launch_template", () => {
      launched = true;
      return { resumed: false, summary: "Created claude-dev" };
    });

    mounted = mountApp(
      <CreatePage templateId={savedWithCreds.id} onClose={() => {}} onLaunched={() => {}} />,
      mock,
    );

    await waitFor(() => document.body.textContent?.includes("Choose an agent or workload") ?? false);
    await clickButton("Choose tools");
    await clickButton("Choose MCP servers");
    await clickButton("Review template");
    await clickButton("Update template");
    await waitFor(() => document.querySelector("h1")?.textContent === "Template updated");

    // Clicking Launch sandbox on the finished panel opens Configure secrets.
    await clickButton("Launch sandbox");
    await waitFor(() => document.querySelector("h1")?.textContent === "Configure secrets");
    expect(launched).toBe(false);

    // Back returns to the saved summary without launching.
    await clickButton("Back");
    await waitFor(() => document.querySelector("h1")?.textContent === "Template updated");

    // Launching again and confirming runs launch_template.
    await clickButton("Launch sandbox");
    await waitFor(() => document.querySelector("h1")?.textContent === "Configure secrets");
    await clickButton("Launch sandbox");
    await waitFor(() => document.body.textContent?.includes("Sandbox launched") ?? false);
    expect(launched).toBe(true);
  }, 60_000);

  it("offers Configure secrets alongside Retry launch after a failed launch in CreatePage", async () => {
    const mock = installTauri();
    let failLaunch = true;
    const savedValues: Array<Record<string, unknown>> = [];

    mock.handle("sandboxes", () => []);
    mock.handle("list_secrets", () => emptySecrets());
    mock.handle("get_providers", () => []);
    mock.handle("discover_kits", () => ({ kits: [zeldocAgent], warnings: [] }));
    mock.handle("read_template_details", () => ({
      template: savedWithCreds,
      agent: zeldocAgent,
      mixins: [],
      arguments: {},
    }));
    mock.handle("update_template", () => savedWithCreds);
    mock.handle("set_secret", (args) => {
      savedValues.push(args);
      return "Stored";
    });
    mock.handle("launch_template", () => {
      if (failLaunch) throw new Error("missing anthropic credential");
      return { resumed: false, summary: "Created claude-dev" };
    });

    mounted = mountApp(
      <CreatePage templateId={savedWithCreds.id} onClose={() => {}} onLaunched={() => {}} />,
      mock,
    );

    await waitFor(() => document.body.textContent?.includes("Choose an agent or workload") ?? false);
    await clickButton("Choose tools");
    await clickButton("Choose MCP servers");
    await clickButton("Review template");
    await clickButton("Update & launch");
    await waitFor(() => document.querySelector("h1")?.textContent === "Configure secrets");

    await clickButton("Launch sandbox");
    await waitFor(() => document.querySelector("h1")?.textContent === "Launch failed");
    expect(findButton("Configure secrets")).toBeDefined();
    expect(findButton("Retry launch")).toBeDefined();

    await clickButton("Configure secrets");
    await waitFor(() => document.querySelector("h1")?.textContent === "Configure secrets");
    await clickButton("Set value");
    const input = document.querySelector<HTMLInputElement>('input[id*="-secret-anthropic"]')!;
    await setInput(input, "sk-ant-fixed");
    failLaunch = false;
    await clickButton("Launch sandbox");

    await waitFor(() => document.body.textContent?.includes("Sandbox launched") ?? false);
    expect(savedValues).toHaveLength(1);
    expect(savedValues[0]).toMatchObject({ scope: "claude-dev", name: "anthropic", value: "sk-ant-fixed" });
  }, 60_000);
});
