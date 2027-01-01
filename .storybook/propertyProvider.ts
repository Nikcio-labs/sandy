import { randomInt } from "node:crypto";
import type { Channel } from "storybook/internal/channels";
import {
  experimental_getStatusStore,
  experimental_getTestProviderStore,
} from "storybook/internal/core-server";
import {
  properties,
  propertyKeys,
  providerId,
  statusId,
  type Property,
} from "../src/test/stories/properties.ts";

export function propertyProvider(
  channel: Channel,
  { port, https }: { port: number; https?: boolean },
) {
  const provider = experimental_getTestProviderStore(providerId);
  const base = `${https ? "https" : "http"}://127.0.0.1:${port}/`;
  function report(key: Property, value: "pending" | "success" | "error", description: string) {
    const typeId = statusId(key);
    experimental_getStatusStore(typeId).set([
      {
        typeId,
        storyId: properties[key].story,
        title: `Property: ${key}`,
        value: `status-value:${value}`,
        description,
      },
    ]);
  }
  async function run(keys: Property[]) {
    if (provider.getState() === "test-provider-state:running") return;
    const seed = randomInt(2 ** 31);
    const numRuns = 5;
    provider.setState("test-provider-state:running");
    for (const key of keys) report(key, "pending", `Waiting · seed ${seed}`);
    try {
      const { chromium } = await import("playwright/test");
      const { runProperty } = await import("../scripts/run-property.ts");
      const browser = await chromium.launch();
      try {
        for (const key of keys) {
          report(key, "pending", `Running · seed ${seed}`);
          try {
            await runProperty(browser, base, "storybook", key, { seed, numRuns });
            report(key, "success", `${numRuns} cases passed · seed ${seed}`);
          } catch (error) {
            report(key, "error", String(error));
          }
        }
      } finally {
        await browser.close();
      }
      provider.setState("test-provider-state:succeeded");
    } catch (error) {
      for (const key of keys) report(key, "error", String(error));
      provider.setState("test-provider-state:crashed");
    }
  }
  provider.onRunAll(() => void run(propertyKeys));
  provider.onClearAll(() => {
    for (const key of propertyKeys) experimental_getStatusStore(statusId(key)).unset();
  });
  channel.on(providerId, (key: Property) => {
    if (propertyKeys.includes(key)) void run([key]);
  });
  return channel;
}
