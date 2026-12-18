/** Real catalog definitions captured from `nikcio/docker-sandboxing` (v4.0.0) and the built-in agents in `src-tauri/src/catalog/mod.rs`. */

import type { KitCredentialDto, KitOptionDto } from "../domain/ipc/catalog";

export type ProviderKitDefinition = Omit<
  KitOptionDto,
  "id" | "provider_id" | "reference" | "source"
> & {
  directory: string;
};

/** Built-in v3 agents emitted by `src-tauri/src/catalog/mod.rs` (`BUILTIN_AGENTS`). */
export const BUILTIN_AGENT_NAMES = [
  "claude",
  "codex",
  "copilot",
  "cursor",
  "devin",
  "docker-agent",
  "droid",
  "gemini",
  "kiro",
  "opencode",
  "shell"
] as const;

/** Built-in v3 agent credentials mirroring `src-tauri/src/catalog/mod.rs`. */
export const BUILTIN_AGENT_CREDENTIALS: Record<string, KitCredentialDto[]> = {
  claude: [
    {
      service: "anthropic",
      label: "Anthropic access",
      description: "Anthropic API access (API key or claude.ai OAuth)",
      required: false,
      env_var: "ANTHROPIC_API_KEY",
      supports_oauth: true,
    },
  ],
  codex: [
    {
      service: "openai",
      description: "OpenAI API access (API key or ChatGPT OAuth)",
      required: false,
      env_var: "OPENAI_API_KEY",
      supports_oauth: true,
    },
  ],
  copilot: [
    {
      service: "github",
      description: "GitHub API access for git and gh",
      required: false,
      env_var: "GH_TOKEN",
      supports_oauth: false,
    },
    {
      service: "copilot",
      description: "Copilot request access, separable from the broader github token",
      required: false,
      env_var: "COPILOT_GITHUB_TOKEN",
      supports_oauth: false,
    },
  ],
  cursor: [
    {
      service: "cursor",
      description: "Cursor API access (API key or Cursor OAuth)",
      required: false,
      env_var: "CURSOR_API_KEY",
      supports_oauth: true,
    },
  ],
  devin: [
    {
      service: "devin",
      description: "Devin account credential captured during in-sandbox login",
      required: false,
      supports_oauth: true,
    },
  ],
  "docker-agent": [
    { service: "anthropic", description: "Anthropic API access", required: false, env_var: "ANTHROPIC_API_KEY" },
    { service: "github", description: "GitHub and Copilot access", required: false, env_var: "GITHUB_TOKEN" },
    { service: "google", description: "Google AI API access", required: false, env_var: "GOOGLE_API_KEY" },
    { service: "mistral", description: "Mistral API access", required: false, env_var: "MISTRAL_API_KEY" },
    { service: "nebius", description: "Nebius API access", required: false, env_var: "NEBIUS_API_KEY" },
    { service: "openai", description: "OpenAI API access", required: false, env_var: "OPENAI_API_KEY" },
    { service: "openrouter", description: "OpenRouter API access", required: false, env_var: "OPENROUTER_API_KEY" },
    { service: "xai", description: "xAI API access", required: false, env_var: "XAI_API_KEY" },
  ],
  droid: [
    {
      service: "droid",
      description: "Factory API access for Droid (API key or WorkOS OAuth)",
      required: false,
      env_var: "FACTORY_API_KEY",
      supports_oauth: true,
    },
  ],
  gemini: [
    {
      service: "google",
      description: "Google AI API access (Gemini API key)",
      required: false,
      env_var: "GEMINI_API_KEY",
    },
  ],
  kiro: [],
  opencode: [
    { service: "github", description: "GitHub and Copilot access", required: false, env_var: "GITHUB_TOKEN" },
    { service: "google", description: "Google AI API access", required: false, env_var: "GOOGLE_GENERATIVE_AI_API_KEY" },
    { service: "groq", description: "Groq API access", required: false, env_var: "GROQ_API_KEY" },
    { service: "openai", description: "OpenAI API access (API key or ChatGPT OAuth)", required: false, env_var: "OPENAI_API_KEY", supports_oauth: true },
    { service: "anthropic", description: "Anthropic API access", required: false, env_var: "ANTHROPIC_API_KEY" },
    { service: "openrouter", description: "OpenRouter API access", required: false, env_var: "OPENROUTER_API_KEY" },
    { service: "xai", description: "xAI API access", required: false, env_var: "XAI_API_KEY" },
  ],
  shell: [],
};

/** All kit descriptors discovered in `nikcio/docker-sandboxing` v4.0.0. */
export const NIKCIO_PROVIDER_KITS: readonly ProviderKitDefinition[] = [
  {
    "name": "docker-hub",
    "display_name": "Docker Hub",
    "description": "Network rules so the in-sandbox Docker engine can pull base images and build containers.",
    "directory": "mixins-v3/docker-hub",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "docker-hub",
    "display_name": "Docker Hub",
    "description": "Network rules so the in-sandbox Docker engine can pull base images and build containers.",
    "directory": "mixins/docker-hub",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "dotnet",
    "display_name": ".NET / NuGet",
    "description": "Installs the .NET SDK as an image layer (from the official multi-arch SDK image), with the NuGet and Microsoft egress restores need.",
    "directory": "mixins-v3/dotnet",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "dotnetVersion",
        "description": ".NET SDK version \u2014 an official sdk image tag (`10.0` = current LTS channel, `latest`, or a full SDK version)",
        "required": false,
        "default": "10.0",
        "choices": [],
        "pattern": "^(latest|[0-9]+\\.[0-9]+(\\.[0-9]+)*)$"
      }
    ]
  },
  {
    "name": "dotnet",
    "display_name": ".NET / NuGet",
    "description": "Install .NET and allow network access to needed domains.",
    "directory": "mixins/dotnet",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "dotnetVersion",
        "description": ".NET SDK version to install (empty = latest)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^[0-9]+\\.[0-9]+\\.[0-9]+$"
      }
    ]
  },
  {
    "name": "env-guard",
    "display_name": "Workspace .env guard",
    "description": "Enforces the no-.env policy in the workspace: clone mode removes .env files (including .env.local-style variants and symlinked .env files) from the sandbox-local copy (warning + short pause), direct mode refuses to start when one exists. No network rules; capability egress comes from the other mixins.",
    "directory": "mixins-v3/env-guard",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "env-guard",
    "display_name": "Workspace .env guard",
    "description": "Enforces the no-.env policy in the workspace: clone mode removes .env files (including .env.local-style variants and symlinked .env files) from the sandbox-local copy (warning + short pause), direct mode refuses to start when one exists. No network rules; capability egress comes from the other mixins.",
    "directory": "mixins/env-guard",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "gcr",
    "display_name": "Google Container Registry",
    "description": "Network rules so the in-sandbox Docker engine can pull base images and build containers.",
    "directory": "mixins-v3/gcr",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "gcr",
    "display_name": "Google Container Registry",
    "description": "Network rules so the in-sandbox Docker engine can pull base images and build containers.",
    "directory": "mixins/gcr",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "ghcr",
    "display_name": "GitHub Container Registry",
    "description": "Network rules so the in-sandbox Docker engine can pull base images and build containers.",
    "directory": "mixins-v3/ghcr",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "ghcr",
    "display_name": "GitHub Container Registry",
    "description": "Network rules so the in-sandbox Docker engine can pull base images and build containers.",
    "directory": "mixins/ghcr",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "github-cli",
    "display_name": "GitHub git identity",
    "description": "The egress gh and git-over-HTTPS need, plus a startup hook that locks the git committer identity to the owner of the github credential. gh itself ships with the base image; this mixin does not install it.",
    "directory": "mixins-v3/github-cli",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "github-cli",
    "display_name": "GitHub CLI",
    "description": "Installs Github CLI",
    "directory": "mixins/github-cli",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "ghVersion",
        "description": "GitHub CLI version to install (empty = latest apt package)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^[0-9]+(\\.[0-9]+)*$"
      }
    ]
  },
  {
    "name": "go",
    "display_name": "Go / Go modules",
    "description": "Adds the Go toolchain as an image layer, with the module-proxy egress Go needs at runtime.",
    "directory": "mixins-v3/go",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "goVersion",
        "description": "Go version \u2014 an official golang image tag (`1` = newest stable 1.x, or `1.25`, `1.25.4`)",
        "required": false,
        "default": "1",
        "choices": [],
        "pattern": "^[0-9]+(\\.[0-9]+){0,2}$"
      }
    ]
  },
  {
    "name": "go",
    "display_name": "Go / Go modules",
    "description": "Add Go toolchain support.",
    "directory": "mixins/go",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "goVersion",
        "description": "Go version to install (empty = latest)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^go[0-9]+(\\.[0-9]+)*$"
      }
    ]
  },
  {
    "name": "herdr",
    "display_name": "Herdr",
    "description": "Installs the Herdr CLI (agent runtime, keeps coding agents running and resume them from any machine) as an image layer.",
    "directory": "mixins-v3/herdr",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "herdrVersion",
        "description": "Herdr release to install (`latest`, or a version with or without the leading `v`)",
        "required": false,
        "default": "latest",
        "choices": [],
        "pattern": "^(latest|v?[0-9]+(\\.[0-9]+)*)$"
      }
    ]
  },
  {
    "name": "herdr",
    "display_name": "Herdr",
    "description": "Installs the Herdr CLI (agent runtime, keeps coding agents running and resume them from any machine) for the agent user.",
    "directory": "mixins/herdr",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "herdrVersion",
        "description": "Herdr version to install (empty = latest)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^v?[0-9]+(\\.[0-9]+)*$"
      }
    ]
  },
  {
    "name": "mcr",
    "display_name": "Microsoft Container Registry",
    "description": "Network rules so the in-sandbox Docker engine can pull base images and build containers.",
    "directory": "mixins-v3/mcr",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "mcr",
    "display_name": "Microsoft Container Registry",
    "description": "Network rules so the in-sandbox Docker engine can pull base images and build containers.",
    "directory": "mixins/mcr",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "nikcio-openapi-codegen",
    "display_name": "OpenAPI Code Generator (C#)",
    "description": "Installs the openapi-code-generator .NET global tool Nikcio.OpenApiCodeGen (on the .NET SDK it also carries) as an image layer.",
    "directory": "mixins-v3/nikcio-openapi-codegen",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "codegenVersion",
        "description": "Nikcio.OpenApiCodeGen version to install",
        "required": false,
        "default": "latest",
        "choices": [],
        "pattern": "^(latest|[0-9]+(\\.[0-9]+)*)$"
      },
      {
        "name": "dotnetVersion",
        "description": ".NET SDK version \u2014 an official sdk image tag (`10.0` = current LTS channel, `latest`, or a full SDK version)",
        "required": false,
        "default": "10.0",
        "choices": [],
        "pattern": "^(latest|[0-9]+\\.[0-9]+(\\.[0-9]+)*)$"
      }
    ]
  },
  {
    "name": "nikcio-openapi-codegen",
    "display_name": "OpenAPI Code Generator (C#)",
    "description": "Installs the openapi-code-generator .NET global tool Nikcio.OpenApiCodeGen.",
    "directory": "mixins/nikcio-openapi-codegen",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "codegenVersion",
        "description": "Nikcio.OpenApiCodeGen version to install (empty = latest)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^[0-9]+(\\.[0-9]+)*$"
      },
      {
        "name": "dotnetVersion",
        "description": ".NET SDK version to install when missing (empty = latest)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^[0-9]+\\.[0-9]+\\.[0-9]+$"
      }
    ]
  },
  {
    "name": "node",
    "display_name": "Node.js / PNPM",
    "description": "Adds Node.js and PNPM (from the official multi-arch Node image) as an image layer, with the egress the npm ecosystem needs at runtime.",
    "directory": "mixins-v3/node",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "nodeVersion",
        "description": "Node.js version \u2014 an official image tag (`lts`, `current`, a major, or a full version)",
        "required": false,
        "default": "lts",
        "choices": [],
        "pattern": "^(lts|current|[0-9]+(\\.[0-9]+){0,2})$"
      },
      {
        "name": "pnpmVersion",
        "description": "PNPM version to install",
        "required": false,
        "default": "latest",
        "choices": [],
        "pattern": "^(latest|[0-9]+(\\.[0-9]+)*)$"
      }
    ]
  },
  {
    "name": "node",
    "display_name": "Node.js / NVM / PNPM",
    "description": "Adds Node.js with nvm and PNPM.",
    "directory": "mixins/node",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "nodeVersion",
        "description": "Node.js version to install (empty = latest)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^(node/)?v?[0-9]+(\\.[0-9]+)*$"
      },
      {
        "name": "nvmVersion",
        "description": "NVM version to clone (empty = latest release)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^v[0-9]+\\.[0-9]+\\.[0-9]+$"
      },
      {
        "name": "pnpmVersion",
        "description": "PNPM version to install (empty = latest)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^[0-9]+(\\.[0-9]+)*$"
      }
    ]
  },
  {
    "name": "omnium",
    "display_name": "Omnium (omnium.no)",
    "description": "Adds support for calling the Omnium API.",
    "directory": "mixins-v3/omnium",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "omnium",
    "display_name": "Omnium (omnium.no)",
    "description": "Adds support for calling the Omnium API.",
    "directory": "mixins/omnium",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "open-egress",
    "display_name": "Open egress (all domains)",
    "description": "Adds an allow all network policy.",
    "directory": "mixins-v3/open-egress",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "open-egress",
    "display_name": "Open egress (all domains)",
    "description": "Adds an allow all network policy.",
    "directory": "mixins/open-egress",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "openapi-ts",
    "display_name": "openapi-typescript / openapi-fetch docs",
    "description": "Adds access to the openapi-ts docs site.",
    "directory": "mixins-v3/openapi-ts",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "openapi-ts",
    "display_name": "openapi-typescript / openapi-fetch docs",
    "description": "Adds access to the openapi-ts docs site.",
    "directory": "mixins/openapi-ts",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "opencode",
    "display_name": "OpenCode",
    "description": "Installs OpenCode 2 as an image layer (official curl installer), ships the permissive opencode config, and merges configs from other mixins using fragments (enabled_*/disabled_* lists union).",
    "directory": "mixins-v3/opencode",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "opencodeVersion",
        "description": "OpenCode version to install (empty = latest)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^v?[0-9]+(\\.[0-9]+)*$"
      }
    ]
  },
  {
    "name": "opencode",
    "display_name": "OpenCode",
    "description": "Installs OpenCode 2 (official curl installer) when the sandbox lacks it, adds the permissive opencode config, and merges configs from other mixins using fragments (enabled_*/disabled_* lists union).",
    "directory": "mixins/opencode",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "opencodeVersion",
        "description": "OpenCode version to install (empty = latest)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^v?[0-9]+(\\.[0-9]+)*$"
      }
    ]
  },
  {
    "name": "opencode-copilot",
    "display_name": "GitHub Copilot provider",
    "description": "GitHub Copilot model provider for OpenCode: merges the provider config into the global opencode config (opencode.json(c)) at startup and allows the network egress the OAuth device-flow sign-in needs.",
    "directory": "mixins-v3/opencode-copilot",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "opencode-copilot",
    "display_name": "GitHub Copilot provider",
    "description": "GitHub Copilot model provider for OpenCode: merges the provider config into the global opencode config (opencode.json(c)) at startup and allows the network egress the OAuth device-flow sign-in needs.",
    "directory": "mixins/opencode-copilot",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "opencode-zeldoc",
    "display_name": "Zeldoc.ai provider",
    "description": "Zeldoc.ai model provider for OpenCode: proxy-managed API key, merges the provider + plugin config into the global opencode config (opencode.json(c)) at startup, a default \"high\" model variant (seeded into the opencode state file), and network rules for the Zeldoc hosts.",
    "directory": "mixins-v3/opencode-zeldoc",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [],
    "credentials": [
      {
        "service": "zeldoc",
        "description": "Zeldoc.ai API key for AI model access.",
        "required": true,
        "env_var": "ZELDOC_API_KEY",
        "supports_oauth": false
      }
    ]
  },
  {
    "name": "opencode-zeldoc",
    "display_name": "Zeldoc.ai provider",
    "description": "Zeldoc.ai model provider for OpenCode: proxy-managed API key, merges the provider + plugin config into the global opencode config (opencode.json(c)) at startup, a default \"high\" model variant (seeded into the opencode state file), and network rules for the Zeldoc hosts.",
    "directory": "mixins/opencode-zeldoc",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [],
    "credentials": [
      {
        "service": "zeldoc",
        "description": "Zeldoc.ai API key for AI model access.",
        "required": true,
        "env_var": "ZELDOC_API_KEY",
        "supports_oauth": false
      }
    ]
  },
  {
    "name": "playwright",
    "display_name": "Playwright",
    "description": "Installs Playwright and the Chromium headless shell for browser automation and testing, as an image layer.",
    "directory": "mixins-v3/playwright",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "nodeVersion",
        "description": "Node.js version \u2014 an official Node image tag (`lts`, `current`, a major, or a full version)",
        "required": false,
        "default": "lts",
        "choices": [],
        "pattern": "^(lts|current|[0-9]+(\\.[0-9]+){0,2})$"
      },
      {
        "name": "playwrightVersion",
        "description": "Playwright version to install",
        "required": false,
        "default": "latest",
        "choices": [],
        "pattern": "^(latest|[0-9]+(\\.[0-9]+)*)$"
      }
    ]
  },
  {
    "name": "playwright",
    "display_name": "Playwright",
    "description": "Installs Playwright and the Chromium headless shell for browser automation and testing.",
    "directory": "mixins/playwright",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "nodeVersion",
        "description": "Node.js version installed via nvm when the base image lacks node (empty = latest)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^(node/)?v?[0-9]+(\\.[0-9]+)*$"
      },
      {
        "name": "nvmVersion",
        "description": "NVM version to clone (empty = latest release)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^v[0-9]+\\.[0-9]+\\.[0-9]+$"
      },
      {
        "name": "playwrightVersion",
        "description": "Playwright version to install (empty = latest)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^[0-9]+(\\.[0-9]+)*$"
      }
    ]
  },
  {
    "name": "python",
    "display_name": "Python / PyPI egress",
    "description": "The PyPI and python.org egress that uv/pip installs and Python development need. Python, pip, and uv ship with the base image; this mixin installs nothing.",
    "directory": "mixins-v3/python",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": []
  },
  {
    "name": "python",
    "display_name": "Python / uv",
    "description": "Adds a uv-managed Python interpreter to the sandbox, with the uv tool for package and venv management.",
    "directory": "mixins/python",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "pythonVersion",
        "description": "CPython version for uv to install (empty = latest stable)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^[0-9]+(\\.[0-9]+){0,2}$"
      },
      {
        "name": "uvVersion",
        "description": "uv version to install (empty = latest)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^[0-9]+(\\.[0-9]+)*$"
      }
    ]
  },
  {
    "name": "repo-clone",
    "display_name": "Repository clone",
    "description": "Clones extra GitHub repositories (owner/repo list from the `repositories` kit argument) into the workspace at sandbox creation. Auth goes through the proxy-managed github credential the built-in agent kit declares; repositories the token cannot access are skipped with a warning.",
    "directory": "mixins-v3/repo-clone",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "repositories",
        "description": "Repositories to clone, one owner/repo per line (whitespace separated also works), e.g. \"owner/api owner/docs\". Empty = clone nothing.",
        "required": false,
        "default": "",
        "choices": []
      }
    ]
  },
  {
    "name": "repo-clone",
    "display_name": "Repository clone",
    "description": "Clones extra GitHub repositories (owner/repo list from the `repositories` kit argument) into the workspace at sandbox creation. Auth goes through the proxy-managed github credential the built-in agent kit declares; repositories the token cannot access are skipped with a warning.",
    "directory": "mixins/repo-clone",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "repositories",
        "description": "Repositories to clone, one owner/repo per line (whitespace separated also works), e.g. \"owner/api owner/docs\". Empty = clone nothing.",
        "required": false,
        "default": "",
        "choices": []
      }
    ]
  },
  {
    "name": "rust",
    "display_name": "Rust / cargo",
    "description": "Adds a Rust toolchain (rustup-managed, with rust-analyzer) as an image layer, with cargo for building and managing Rust packages and the crates.io egress builds need.",
    "directory": "mixins-v3/rust",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "profile",
        "description": "rustup profile (minimal, default, or complete)",
        "required": false,
        "default": "default",
        "choices": [
          "minimal",
          "default",
          "complete"
        ]
      },
      {
        "name": "rustVersion",
        "description": "Rust toolchain for rustup to install",
        "required": false,
        "default": "stable",
        "choices": [],
        "pattern": "^(stable|beta|nightly|[0-9]+\\.[0-9]+\\.[0-9]+)$"
      }
    ]
  },
  {
    "name": "rust",
    "display_name": "Rust / cargo",
    "description": "Adds a Rust toolchain to the sandbox, with cargo for building and managing Rust packages.",
    "directory": "mixins/rust",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "profile",
        "description": "rustup profile (minimal, default, or complete)",
        "required": false,
        "default": "default",
        "choices": [
          "minimal",
          "default",
          "complete"
        ]
      },
      {
        "name": "rustVersion",
        "description": "Rust toolchain for rustup to install (empty = stable)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^(stable|beta|nightly|[0-9]+\\.[0-9]+\\.[0-9]+)$"
      }
    ]
  },
  {
    "name": "sbx",
    "display_name": "sbx CLI (Docker Sandboxes)",
    "description": "Installs the Docker Sandboxes CLI (docker-sbx) as an image layer.",
    "directory": "mixins-v3/sbx",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "sbxVersion",
        "description": "Docker Sandboxes CLI (docker-sbx) apt package version to install (empty = latest apt candidate)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^[0-9][0-9A-Za-z.+~:-]*$"
      }
    ]
  },
  {
    "name": "sbx",
    "display_name": "sbx CLI (Docker Sandboxes)",
    "description": "Installs the Docker Sandboxes CLI (docker-sbx).",
    "directory": "mixins/sbx",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "sbxVersion",
        "description": "Docker Sandboxes CLI (docker-sbx) apt package version to install (empty = latest apt candidate)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^[0-9][0-9A-Za-z.+~:-]*$"
      }
    ]
  },
  {
    "name": "uniform",
    "display_name": "Uniform (uniform.app)",
    "description": "Adds Uniform API key injection and network rules for the Uniform dashboard, Management API, and Edge Delivery API.",
    "directory": "mixins-v3/uniform",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [],
    "credentials": [
      {
        "service": "uniform",
        "description": "Uniform API key (a service account key or personal access token) for the Management API and Edge Delivery API.",
        "required": false,
        "env_var": "UNIFORM_API_KEY",
        "supports_oauth": false
      }
    ]
  },
  {
    "name": "uniform",
    "display_name": "Uniform (uniform.app)",
    "description": "Adds Uniform API key injection and network rules for the Uniform dashboard, Management API, and Edge Delivery API.",
    "directory": "mixins/uniform",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [],
    "credentials": [
      {
        "service": "uniform",
        "description": "Uniform API key (a service account key or personal access token) for the Management API and Edge Delivery API.",
        "required": false,
        "env_var": "UNIFORM_API_KEY",
        "supports_oauth": false
      }
    ]
  },
  {
    "name": "zsh",
    "display_name": "Zsh + Oh My Zsh",
    "description": "Installs zsh with Oh My Zsh and makes it the agent's login shell.",
    "directory": "mixins-v3/zsh",
    "schema_version": 3,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "ohMyZshRef",
        "description": "Oh My Zsh git ref to clone (empty = master HEAD)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^[A-Za-z0-9._/-]+$"
      },
      {
        "name": "zshVersion",
        "description": "zsh apt package version to install (empty = latest apt candidate)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^[0-9][0-9A-Za-z.+~:-]*$"
      }
    ]
  },
  {
    "name": "zsh",
    "display_name": "Zsh + Oh My Zsh",
    "description": "Installs zsh with Oh My Zsh for the agent user and makes it the login shell.",
    "directory": "mixins/zsh",
    "schema_version": 2,
    "kind": "mixin",
    "required_agent": null,
    "arguments": [
      {
        "name": "ohMyZshRef",
        "description": "Oh My Zsh git ref to clone (empty = master HEAD)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^[A-Za-z0-9._/-]+$"
      },
      {
        "name": "zshVersion",
        "description": "zsh apt package version to install (empty = latest apt candidate)",
        "required": false,
        "default": "",
        "choices": [],
        "pattern": "^$|^[0-9][0-9A-Za-z.+~:-]*$"
      }
    ]
  }
];
