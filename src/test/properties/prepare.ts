import { expect, type Page } from "playwright/test";
import type { Property } from "../stories/properties.ts";
import { button } from "./support.ts";

// Storybook reaches these entry states through the story's play function.
export async function prepareApp(page: Page, property: Property) {
  switch (property) {
    case "errors":
      await button(page, "Stop").click();
      await page.getByRole("alert").filter({ hasText: "Stop unavailable" }).waitFor();
      break;
    case "fuzzSetup":
    case "setup":
      await button(page, "Install sbx").waitFor();
      break;
    case "pendingSignIn":
      await button(page, "Sign in").click();
      await expect(button(page, "Sign in")).toBeDisabled();
      break;
    case "fuzzDashboard":
    case "search":
    case "lifecycle":
    case "inspectorScroll":
      await button(page, "Stop").waitFor();
      break;
    case "fuzzCreate":
    case "tools":
    case "names":
      await button(page, "Create sandbox").click();
      await button(page, "Next").click();
      if (property === "tools") break;
      await page
        .locator("label.option")
        .filter({ has: page.getByRole("radio", { name: /^shell\b/ }) })
        .click();
      await button(page, "Choose tools").click();
      await page.locator("label.tool-option").filter({ hasText: "Node.js / PNPM" }).click();
      await button(page, "Choose MCP servers").click();
      await button(page, "Review template").click();
      await page.getByPlaceholder("Template name").fill("web-tools");
      break;
    case "fuzzConnect":
    case "connection":
      await button(page, "Open options for web").click();
      break;
    case "fuzzTemplates":
    case "deletion":
    case "templateNavigation":
      await button(page, "Templates").click();
      break;
    case "yamlAutocomplete":
      await button(page, "Templates").click();
      await button(page, /^Web app/).click();
      await button(page, "Advanced").click();
      await page.getByText(/Valid schema/).waitFor();
      break;
    case "providersLayout":
      await button(page, "Settings").click();
      await button(page, /Kit providers/).click();
      await button(page, "Save providers").waitFor();
      break;
    case "fuzzServers":
    case "servers":
      await button(page, "MCP servers").click();
      await button(page, "Saved (3)").click();
      break;
    case "fuzzSettings":
    case "focus":
    case "disabled":
    case "suggestions":
    case "secrets":
      await button(page, "Settings").click();
      await button(page, /^Secrets/).click();
      await button(page, "Add secret").click();
      if (property === "disabled") {
        await page.getByRole("combobox", { name: "Scope" }).fill("global");
        await page.getByRole("combobox", { name: "Secret name" }).fill("github");
        await page.getByLabel("New value").fill("synthetic");
        await page
          .getByRole("dialog")
          .getByRole("button", { name: "Add secret", exact: true })
          .click();
        await page.getByText(/Adding…/).waitFor();
      }
      break;
    case "fuzzUpdates":
    case "updates":
      await button(page, "Settings").click();
      await button(page, "Download update").waitFor();
      break;
  }
}
