import { describe, expect, it } from "vite-plus/test";
import {
  toCatalog,
  toKitArguments,
  toKitOption,
  toKitOptionDto,
  toProvider,
  toProviderDto,
} from "./catalog";
import type { CatalogDto, KitOptionDto, ProviderDto } from "./ipc/catalog";
import type { SetupStatusDto } from "./ipc/sandbox";
import type { SecretListDto } from "./ipc/secrets";
import type { SettingRecordDto } from "./ipc/settings";
import type { TemplateDetailsDto } from "./ipc/templates";
import { toMcpServerDetails, toSandboxMcp, toServerSandboxes } from "./mcp";
import { toPreferences } from "./preferences";
import { toSandboxInfo, toSetupStatus } from "./sandbox";
import { canManageSecret, toSecretList } from "./secrets";
import { toSettingRecord } from "./settings";
import type { SaveTemplateRequest, UpdateTemplateRequest } from "./templates";
import {
  toLaunchProgress,
  toSaveTemplateRequestDto,
  toSavedTemplate,
  toTemplateDetails,
  toUpdateTemplateRequestDto,
} from "./templates";

const kitDto: KitOptionDto = {
  id: "kit:agent",
  name: "Agent",
  display_name: null,
  description: "An agent kit.",
  source: "kits/agent",
  schema_version: 2,
  kind: "agent",
  provider_id: "provider",
  required_agent: null,
  reference: "v1.2.3",
  arguments: [
    {
      name: "MODEL",
      description: "Model to use.",
      required: true,
      default: "fast",
      choices: ["fast", "deep"],
      pattern: null,
    },
  ],
};

const mixinDto: KitOptionDto = {
  ...kitDto,
  id: "kit:mixin",
  name: "Mixin",
  display_name: "Friendly Mixin",
  source: "mixins/mixin",
  kind: "mixin",
  arguments: [],
};

const savedTemplateDto = {
  id: "tpl-1",
  name: "Web app",
  path: "/templates/web-app.yaml",
  agent: "agent",
  workspace: "/projects/web",
  kit_version: 2,
  content: 'schemaVersion: "1"\n',
};

describe("catalog mappings", () => {
  it("maps nested kits and arguments without sharing arrays", () => {
    const dto: CatalogDto = { kits: [kitDto], warnings: ["one"] };

    const catalog = toCatalog(dto);

    expect(catalog.kits[0]).toMatchObject({
      id: "kit:agent",
      schemaVersion: 2,
      kind: "agent",
      providerId: "provider",
      reference: "v1.2.3",
    });
    expect(catalog.kits[0].arguments[0]).toEqual(kitDto.arguments[0]);
    expect(catalog.kits[0].arguments[0].pattern).toBeNull();

    const patterned = toKitOption({
      ...kitDto,
      arguments: [{ ...kitDto.arguments[0], pattern: "^[a-z]+$" }],
    })!;
    expect(patterned.arguments[0].pattern).toBe("^[a-z]+$");
    expect(toKitOptionDto(patterned).arguments[0].pattern).toBe("^[a-z]+$");

    catalog.kits[0].arguments[0].choices.push("changed");
    catalog.warnings.push("two");
    expect(kitDto.arguments[0].choices).toEqual(["fast", "deep"]);
    expect(dto.warnings).toEqual(["one"]);
  });

  it("excludes malformed and duplicate rows without failing the catalog", () => {
    const unsupported = { ...kitDto, id: "kit:unsupported", schema_version: 4 } as KitOptionDto;
    const unknownKind = { ...kitDto, id: "kit:unknown-kind", kind: "future" } as KitOptionDto;
    const missingArguments = {
      ...kitDto,
      id: "kit:missing-arguments",
      arguments: undefined,
    } as unknown as KitOptionDto;
    const invalidReference = {
      ...kitDto,
      id: "kit:invalid-reference",
      reference: 3,
    } as unknown as KitOptionDto;
    const invalidDisplayName = {
      ...kitDto,
      id: "kit:invalid-display-name",
      display_name: 3,
    } as unknown as KitOptionDto;
    const invalidPattern = {
      ...kitDto,
      id: "kit:invalid-pattern",
      arguments: [{ ...kitDto.arguments[0], pattern: 3 }],
    } as unknown as KitOptionDto;
    const dto: CatalogDto = {
      kits: [
        kitDto,
        unsupported,
        unknownKind,
        missingArguments,
        invalidReference,
        invalidDisplayName,
        invalidPattern,
        null as unknown as KitOptionDto,
        { ...kitDto },
      ],
      warnings: ["provider note"],
    };

    const catalog = toCatalog(dto);

    expect(catalog.kits.map((kit) => kit.id)).toEqual(["kit:agent"]);
    expect(catalog.warnings).toEqual([
      "provider note",
      "8 entries with incomplete, unsupported, or duplicate kit metadata were excluded.",
    ]);
  });

  it("maps legacy kit metadata without a reference to an unknown version", () => {
    const legacy = { ...kitDto };
    delete legacy.reference;

    const kit = toKitOption(legacy)!;

    expect(kit.reference).toBeNull();
    expect(toKitOptionDto(kit).reference).toBeNull();
  });

  it("maps a provider display name to a label and treats blank labels as absent", () => {
    expect(toKitOption(mixinDto)!.displayName).toBe("Friendly Mixin");
    expect(toKitOption({ ...mixinDto, display_name: "   " })!.displayName).toBeNull();
    expect(toKitOption({ ...mixinDto, display_name: undefined })!.displayName).toBeNull();
    expect(toKitOptionDto(toKitOption(mixinDto)!).display_name).toBe("Friendly Mixin");
  });

  it("round-trips a provider through its DTO", () => {
    const dto: ProviderDto = {
      id: "provider",
      label: "Provider",
      kind: "github",
      repository: "owner/repository",
      reference: "v1",
      enabled: true,
    };

    expect(toProviderDto(toProvider(dto))).toEqual(dto);
  });

  it("preserves provider kinds the app does not know", () => {
    const dto: ProviderDto = {
      id: "provider",
      label: "Provider",
      kind: "future-kind",
      repository: "owner/repository",
      reference: "",
      enabled: true,
    };

    expect(toProvider(dto).kind).toBe("future-kind");
  });

  it("maps kit credentials and preserves them across DTO round-trips", () => {
    const withCreds: KitOptionDto = {
      ...mixinDto,
      credentials: [
        {
          service: "zeldoc",
          label: "Zeldoc API",
          description: "Zeldoc API key",
          required: true,
          env_var: "ZELDOC_API_KEY",
          supports_oauth: false,
        },
      ],
    };
    const kit = toKitOption(withCreds)!;
    expect(kit.credentials).toEqual([
      {
        service: "zeldoc",
        label: "Zeldoc API",
        description: "Zeldoc API key",
        required: true,
        envVar: "ZELDOC_API_KEY",
        supportsOauth: false,
      },
    ]);
    expect(toKitOptionDto(kit).credentials).toEqual(withCreds.credentials);
    expect(
      toKitOption({ ...mixinDto, credentials: [{ service: "" }] }),
    ).toBeNull();
  });

  it("encodes kits and deep-copies argument records", () => {
    const kit = toKitOption(kitDto)!;
    const arguments_ = { "kit:agent": { MODEL: "deep" } };

    const encoded = toKitOptionDto(kit);
    const encodedArguments = toKitArguments(arguments_);

    expect(encoded).toEqual(kitDto);
    expect(encoded).not.toBe(kit);
    expect(encoded.arguments[0]).not.toBe(kit.arguments[0]);
    expect(encodedArguments).toEqual(arguments_);
    expect(encodedArguments["kit:agent"]).not.toBe(arguments_["kit:agent"]);
  });
});

describe("template mappings", () => {
  it("maps nested template details", () => {
    const dto: TemplateDetailsDto = {
      template: savedTemplateDto,
      agent: kitDto,
      mixins: [mixinDto],
      arguments: { "kit:agent": { MODEL: "fast" } },
    };

    const details = toTemplateDetails(dto);

    expect(details.template).toEqual({
      id: "tpl-1",
      name: "Web app",
      path: "/templates/web-app.yaml",
      source: "managed",
      agent: "agent",
      workspace: "/projects/web",
      workspaceClone: false,
      additionalWorkspaces: [],
      kitVersion: 2,
      content: 'schemaVersion: "1"\n',
    });
    expect(details.template).not.toBe(dto.template);
    expect(details.agent.arguments[0]).toEqual(kitDto.arguments[0]);
    expect(details.mixins.map((mixin) => mixin.id)).toEqual(["kit:mixin"]);
    expect(details.arguments).toEqual({ "kit:agent": { MODEL: "fast" } });
    expect(details.arguments["kit:agent"]).not.toBe(dto.arguments["kit:agent"]);
  });

  it("maps linked local environment files with a null kit version", () => {
    const template = toSavedTemplate({
      ...savedTemplateDto,
      source: "local_file",
      workspace: "./app",
      kit_version: null,
    });

    expect(template.source).toBe("local_file");
    expect(template.workspace).toBe("./app");
    expect(template.kitVersion).toBeNull();
  });

  it("maps template credentials and copies sources without sharing the array", () => {
    const dto = {
      ...savedTemplateDto,
      credentials: [
        {
          service: "anthropic",
          label: "Anthropic access",
          description: "Anthropic API key",
          required: false,
          env_var: "ANTHROPIC_API_KEY",
          supports_oauth: true,
          sources: ["claude"],
          from_mixin: false,
          defined_in_template: false,
        },
      ],
    };
    const template = toSavedTemplate(dto);
    expect(template.credentials).toEqual([
      {
        service: "anthropic",
        label: "Anthropic access",
        description: "Anthropic API key",
        required: false,
        envVar: "ANTHROPIC_API_KEY",
        supportsOauth: true,
        sources: ["claude"],
        fromMixin: false,
        definedInTemplate: false,
      },
    ]);
    template.credentials![0].sources.push("mutated");
    expect(dto.credentials[0].sources).toEqual(["claude"]);
  });

  it("maps saved MCP attachments and copies them without sharing the array", () => {
    const dto = { ...savedTemplateDto, mcp_servers: ["notion", "filesystem"] };

    const template = toSavedTemplate(dto);

    expect(template.mcpServers).toEqual(["notion", "filesystem"]);
    expect(template.mcpServers).not.toBe(dto.mcp_servers);
    template.mcpServers?.push("linear");
    expect(dto.mcp_servers).toEqual(["notion", "filesystem"]);
    expect(toSavedTemplate(savedTemplateDto).mcpServers).toBeUndefined();
  });

  it("encodes nested requests and leaves absent save paths absent", () => {
    const request: SaveTemplateRequest = {
      name: "Web app",
      workspace: "/projects/web",
      workspaceClone: true,
      additionalWorkspaces: [
        { path: "/projects/shared", target: "/workspace/shared", readOnly: true },
      ],
      agent: toKitOption(kitDto)!,
      mixins: [toKitOption(mixinDto)!],
      arguments: { "kit:agent": { MODEL: "deep" } },
    };

    const withoutPath = toSaveTemplateRequestDto(request);
    const withPath = toSaveTemplateRequestDto({ ...request, savePath: "/templates/web.yaml" });

    expect(withoutPath.agent).toEqual(kitDto);
    expect(withoutPath.mixins).toEqual([mixinDto]);
    expect(withoutPath.arguments).toEqual({ "kit:agent": { MODEL: "deep" } });
    expect(withoutPath.workspace_clone).toBe(true);
    expect(withoutPath.additional_workspaces).toEqual([
      { path: "/projects/shared", target: "/workspace/shared", read_only: true },
    ]);
    expect(withoutPath.save_path).toBeUndefined();
    expect(withoutPath.mcp_servers).toBeUndefined();
    expect(withPath.save_path).toBe("/templates/web.yaml");
    expect(withPath.agent).not.toBe(request.agent);
    expect(withPath.arguments["kit:agent"]).not.toBe(request.arguments["kit:agent"]);
  });

  it("encodes MCP attachments for saves and updates without sharing the array", () => {
    const servers = ["notion", "filesystem"];
    const request: SaveTemplateRequest = {
      name: "Web app",
      workspace: "/projects/web",
      agent: toKitOption(kitDto)!,
      mixins: [],
      arguments: {},
      mcpServers: servers,
    };
    const update: UpdateTemplateRequest = {
      name: "Web app",
      workspace: "/projects/web",
      agent: toKitOption(kitDto)!,
      mixins: [],
      arguments: {},
      mcpServers: servers,
    };

    const saved = toSaveTemplateRequestDto(request);
    const updated = toUpdateTemplateRequestDto(update);

    expect(saved.mcp_servers).toEqual(servers);
    expect(updated.mcp_servers).toEqual(servers);
    expect(saved.mcp_servers).not.toBe(servers);
    expect(updated.mcp_servers).not.toBe(servers);
    expect(
      toUpdateTemplateRequestDto({ ...update, mcpServers: undefined }).mcp_servers,
    ).toBeUndefined();
  });

  it("maps launch progress by kind", () => {
    expect(toLaunchProgress({ kind: "output", text: "console line" })).toEqual({
      kind: "output",
      text: "console line",
    });
    expect(toLaunchProgress({ kind: "ready" })).toEqual({ kind: "ready" });
  });
});

describe("MCP mappings", () => {
  it("maps gateway state and copies attached server names", () => {
    const dto = { mode: "static", servers: ["notion"] };

    const state = toSandboxMcp(dto);

    expect(state).toEqual(dto);
    expect(state.servers).not.toBe(dto.servers);
    state.servers?.push("linear");
    expect(dto.servers).toEqual(["notion"]);
    expect(toSandboxMcp({ mode: null, servers: null })).toEqual({
      mode: null,
      servers: null,
    });
  });

  it("maps inspected server metadata and server sandbox attachments", () => {
    const command = ["npx", "-y", "@playwright/mcp@latest"];
    const details = toMcpServerDetails({
      url: "",
      registryUrl: null,
      image: null,
      command,
    });
    expect(details).toEqual({
      url: null,
      registryUrl: null,
      image: null,
      command: ["npx", "-y", "@playwright/mcp@latest"],
    });
    expect(details.command).not.toBe(command);

    expect(
      toServerSandboxes({
        sandboxes: [{ name: "web", state: "running" }],
        stopped: 2,
        unchecked: 1,
      }),
    ).toEqual({
      sandboxes: [{ name: "web", state: "running" }],
      stopped: 2,
      unchecked: 1,
    });
    expect(toServerSandboxes({ sandboxes: [], unchecked: 0 })).toEqual({
      sandboxes: [],
      stopped: 0,
      unchecked: 0,
    });
  });
});

describe("setup and secret mappings", () => {
  it("preserves CLI values the app does not recognise", () => {
    const sandbox = toSandboxInfo({
      name: "future",
      state: "paused by policy",
      agent: "future-agent",
      workspaces: ["/home/me/first"],
    });

    expect(sandbox).toEqual({
      name: "future",
      state: "paused by policy",
      agent: "future-agent",
      workspaces: ["/home/me/first"],
    });
  });

  it("maps nested check explanations without sharing them", () => {
    const dto: SetupStatusDto = {
      sbx_installed: true,
      signed_in: true,
      image_paste_on: null,
      ssh_set_up: false,
      daemon_restart_required: true,
      auth_explanation: { message: "Signed in.", detail: "Details.", hint: null },
      ssh_explanation: null,
      warnings: ["A warning."],
      issues: [],
    };

    const status = toSetupStatus(dto);

    expect(status.authExplanation).toEqual(dto.auth_explanation);
    expect(status.authExplanation).not.toBe(dto.auth_explanation);
    expect(status.sshExplanation).toBeNull();
    expect(status.warnings).toEqual(["A warning."]);
    expect(status.warnings).not.toBe(dto.warnings);
    expect(status.daemonRestartRequired).toBe(true);
  });

  it("keeps unavailable setup checks absent", () => {
    const status = toSetupStatus({
      sbx_installed: false,
      signed_in: false,
      image_paste_on: null,
      ssh_set_up: null,
      daemon_restart_required: false,
    });

    expect(status.authExplanation).toBeUndefined();
    expect(status.sshExplanation).toBeUndefined();
    expect(status.warnings).toBeUndefined();
    expect(status.issues).toBeUndefined();
    expect(status.daemonRestartRequired).toBe(false);
  });

  it("maps the dismissed clipboard tip preference", () => {
    expect(toPreferences({ clipboard_tip_dismissed: true })).toEqual({
      clipboardTipDismissed: true,
    });
    expect(toPreferences({ clipboard_tip_dismissed: false })).toEqual({
      clipboardTipDismissed: false,
    });
  });

  it("maps nested secret records and list arrays", () => {
    const dto: SecretListDto = {
      secrets: [
        {
          scope: "global",
          scopeKind: "global",
          type: "service",
          name: "GitHub",
          secret: "****",
        },
        {
          scope: "host-only",
          scopeKind: "hostOnly",
          type: "registry",
          name: "ghcr.io",
          secret: "ghcr****",
        },
      ],
      customSecrets: [
        {
          scope: null,
          environmentVariable: "API_KEY",
          placeholder: null,
          targets: ["example.org"],
        },
      ],
      shadowedServices: ["GitHub"],
      envOnlyCount: 2,
    };

    const list = toSecretList(dto);

    expect(list.secrets[0].preview).toBe("****");
    expect(list.secrets[0].scopeKind).toBe("global");
    expect(list.secrets[1].scopeKind).toBe("hostOnly");
    expect(list.secrets[1].type).toBe("registry");
    expect(list.customSecrets[0].scope).toBe("global");
    expect(list.customSecrets[0].environmentVariable).toBe("API_KEY");
    expect(list.customSecrets[0].targets).not.toBe(dto.customSecrets[0].targets);
    expect(list.shadowedServices).toEqual(["GitHub"]);
    expect(list.envOnlyCount).toBe(2);

    list.shadowedServices.push("changed");
    expect(dto.shadowedServices).toEqual(["GitHub"]);
  });

  it("offers the service-secret actions only for rows they can address", () => {
    const list = toSecretList({
      secrets: [
        {
          scope: "global",
          scopeKind: "global",
          type: "service",
          name: "github",
          secret: "(stored)",
        },
        {
          scope: "boxbox",
          scopeKind: "sandbox",
          type: "service",
          name: "github",
          secret: "(stored)",
        },
        {
          scope: "host-only",
          scopeKind: "hostOnly",
          type: "registry",
          name: "ghcr.io",
          secret: "ghcr****",
        },
        {
          scope: "global",
          scopeKind: "global",
          type: "registry",
          name: "ghcr.io",
          secret: "ghcr****",
        },
        // The CLI can list a service row in `host-only` (what the old Set path created); it is still not a sandbox name.
        {
          scope: "host-only",
          scopeKind: "hostOnly",
          type: "service",
          name: "ghcr.io",
          secret: "(stored)",
        },
      ],
      customSecrets: [],
      shadowedServices: [],
      envOnlyCount: 0,
    });

    expect(list.secrets.map(canManageSecret)).toEqual([true, true, false, false, false]);
  });

  it("preserves absent setting fields and copies options", () => {
    const dto: SettingRecordDto = {
      key: "clipboard.imagePaste",
      type: "bool",
      description: "Allow pasting images.",
      source: "default",
      options: ["on", "off"],
      envVar: "SBX_PASTE",
      requiresRestart: false,
    };

    const setting = toSettingRecord(dto);

    expect(setting.environmentVariable).toBe("SBX_PASTE");
    expect(setting.requiresRestart).toBe(false);
    expect("default" in setting).toBe(false);
    expect("value" in setting).toBe(false);
    expect(setting.options).not.toBe(dto.options);

    setting.options?.push("changed");
    expect(dto.options).toEqual(["on", "off"]);
  });
});
