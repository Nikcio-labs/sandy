// The manager bundler uses the classic JSX runtime, unlike the Vite preview.
import React from "react";
import {
  addons,
  types,
  useParameter,
  useStorybookApi,
  useStorybookState,
  experimental_getStatusStore,
  experimental_useStatusStore,
  experimental_useTestProviderStore,
} from "storybook/manager-api";
import { AddonPanel, Button } from "storybook/internal/components";
import {
  properties,
  propertyKeys,
  providerId,
  relatedProperties,
  statusId,
} from "../src/test/stories/properties";
import { sandyPalette } from "./theme";
import { invariants } from "../src/test/properties/invariants";

const live = (globalThis as { CONFIG_TYPE?: string }).CONFIG_TYPE === "DEVELOPMENT";
const useRunning = () =>
  experimental_useTestProviderStore((state) => state[providerId] === "test-provider-state:running");

function Properties() {
  const api = useStorybookApi();
  const { storyId } = useStorybookState();
  const rules = useParameter<string[]>("rules", []);
  const docs = useParameter<{ description?: { story?: string } }>("docs", {});
  const statuses = experimental_useStatusStore();
  const running = useRunning();
  const keys = relatedProperties(storyId);
  const windowStory = storyId.startsWith("windows-");
  const checks = invariants.filter(
    ({ components }) =>
      windowStory ||
      !components.length ||
      components.some((slug) => `components-${slug}` === storyId),
  );
  return (
    <div
      role="region"
      aria-label="Story properties"
      style={{ padding: "16px 20px", lineHeight: 1.55, maxWidth: 960, fontSize: 13 }}
    >
      <strong>Behavior</strong>
      {rules.length > 0 ? (
        <ul style={{ paddingLeft: 20 }}>
          {rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      ) : (
        <p>{docs.description?.story}</p>
      )}
      <details open={!windowStory}>
        <summary style={{ cursor: "pointer" }}>
          <strong>Always checked ({checks.length})</strong>
        </summary>
        <ul style={{ paddingLeft: 20 }}>
          {checks.map(({ rule }) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </details>
      {keys.length > 0 && <strong>Generated checks</strong>}
      {keys.map((key) => {
        const { story, rule } = properties[key];
        const result = statuses[story]?.[statusId(key)];
        return (
          <section
            key={key}
            style={{ padding: "12px 0", borderTop: `1px solid ${sandyPalette.line}`, marginTop: 8 }}
          >
            <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <strong>{key}</strong>
              {story !== storyId && (
                <Button
                  ariaLabel={`Open test story for ${key}`}
                  onClick={() => api.selectStory(story)}
                >
                  Open test story
                </Button>
              )}
              {live && (
                <Button
                  ariaLabel={`Run property ${key}`}
                  disabled={running}
                  onClick={() => api.emit(providerId, key)}
                >
                  Run property
                </Button>
              )}
              <code>pnpm test:properties both {key}</code>
            </div>
            <p style={{ margin: "6px 0" }}>{rule}</p>
            {result && (
              <div
                role="status"
                style={{
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                  color:
                    result.value === "status-value:error"
                      ? sandyPalette.brandDark
                      : sandyPalette.muted,
                }}
              >
                {result.description}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Summary(): React.ReactElement {
  const statuses = experimental_useStatusStore();
  const results = propertyKeys.map(
    (key) => statuses[properties[key].story]?.[statusId(key)]?.value,
  );
  const passed = results.filter((value) => value === "status-value:success").length;
  const failed = results.filter((value) => value === "status-value:error").length;
  const running = useRunning();
  return (
    <div style={{ padding: "8px 12px", fontSize: 12 }} role="status">
      <strong>UI properties</strong> · {running ? "Running · " : ""}
      {passed}/{propertyKeys.length} passed{failed ? ` · ${failed} failed` : ""}
    </div>
  );
}

addons.register(providerId, (api) => {
  addons.add(providerId, {
    type: types.PANEL,
    title: "Properties",
    match: ({ viewMode, storyId }) => viewMode === "story" && !storyId?.startsWith("foundations--"),
    render: ({ active }) => (
      <AddonPanel active={!!active}>
        <Properties />
      </AddonPanel>
    ),
  });
  if (!live) return;
  const stores = propertyKeys.map((key) => experimental_getStatusStore(statusId(key)));
  for (const store of stores)
    store.onSelect(() => {
      api.setSelectedPanel(providerId);
      api.togglePanel(true);
    });
  addons.add(`${providerId}/tests`, {
    type: types.experimental_TEST_PROVIDER,
    render: Summary,
    clear: () => stores.forEach((store) => store.unset()),
  });
});
