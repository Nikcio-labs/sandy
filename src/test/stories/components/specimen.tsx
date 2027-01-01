import type { Decorator, ReactRenderer } from "@storybook/react-vite";
import type { StoryAnnotations } from "storybook/internal/types";
import { useArgs } from "storybook/preview-api";
import type { ReactElement } from "react";
import "../gallery.css";

export const frame: Decorator = (Story, { title, name, viewMode }) => (
  <div className="sample">
    {viewMode === "story" && (
      <div className="sample-label">
        <span>{title.split("/").pop()}</span> / {name}
      </div>
    )}
    <Story />
  </div>
);

export function select(...options: (string | number)[]) {
  return { control: "select" as const, options };
}

// Keep the canvas and Controls on the same source of state, including reset and URL overrides.
export function specimen<T extends Record<string, unknown>>(
  defaults: T,
  rules: readonly string[],
  render: (args: T, update: (patch: Partial<T>) => void) => ReactElement,
  argTypes?: NoInfer<StoryAnnotations<ReactRenderer, T>["argTypes"]>,
  presets?: Record<string, Partial<NoInfer<T>>>,
): StoryAnnotations<ReactRenderer, T> {
  return {
    args: defaults,
    argTypes,
    parameters: { rules, docs: { description: { story: rules[0] } } },
    render: function Render(args) {
      const [, update, reset] = useArgs<T>();
      return (
        <>
          {render(args, update)}
          {presets && (
            <div className="sample-presets" role="group" aria-label="Variant presets">
              <button type="button" className="btn small" onClick={() => reset()}>
                Default
              </button>
              {Object.entries(presets).map(([label, patch]) => (
                <button
                  type="button"
                  className="btn small"
                  key={label}
                  onClick={() => {
                    reset();
                    update(patch);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </>
      );
    },
  };
}
