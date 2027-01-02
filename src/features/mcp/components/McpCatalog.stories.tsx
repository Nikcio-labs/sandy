import type { Meta } from "@storybook/react-vite";
import App from "../../../App";

import { screen } from "../../../test/stories/screen";

const catalog = ["MCP servers"];

export default { title: "Windows/MCP servers/Presets", component: App } satisfies Meta<typeof App>;

function hosted(provider: string) {
  return screen(
    "ready",
    [...catalog, new RegExp(`^${provider}\\b`)],
    /Server URL/,
    undefined,
    `${provider} preset with the hosted endpoint and optional advanced web settings.`,
  );
}
export const Airtable = hosted("Airtable");
export const Canva = hosted("Canva");
export const ClickUp = { ...hosted("ClickUp"), name: "ClickUp" };
export const CloudflareDocs = hosted("Cloudflare Docs");
export const DockerReleases = screen(
  "ready",
  [...catalog, /^Docker Releases/],
  /Package URL/,
  undefined,
  "Bundled Docker Releases manifest with its package URL.",
);
export const Figma = hosted("Figma");
export const GitLab = { ...hosted("GitLab"), name: "GitLab" };
export const Grafana = hosted("Grafana");
export const Miro = hosted("Miro");
export const Notion = hosted("Notion");
export const Vercel = hosted("Vercel");
export const Zapier = hosted("Zapier");
