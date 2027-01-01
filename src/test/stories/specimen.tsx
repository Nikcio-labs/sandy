import type { Decorator, ReactRenderer } from "@storybook/react-vite";
import type { StoryAnnotations } from "storybook/internal/types";
import { useArgs } from "storybook/preview-api";
import { useId, useRef, useState, type ReactElement } from "react";
import { Button } from "../../common/components/Button";
import Icon from "../../common/components/Icon";
import "./gallery.css";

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

type RenderSample<T> = (
  args: T,
  update: (patch: Partial<T>) => void,
  id: string,
  isExample: boolean,
) => ReactElement;

// Each example owns its edits and radio group, independent of the playground and Storybook Controls.
function Example<T>({ initial, render }: { initial: T; render: RenderSample<T> }) {
  const [args, setArgs] = useState(initial);
  return render(args, (patch) => setArgs((current) => ({ ...current, ...patch })), useId(), true);
}

export function specimen<T extends Record<string, unknown>>(
  defaults: T,
  rules: readonly string[],
  render: RenderSample<T>,
  argTypes?: NoInfer<StoryAnnotations<ReactRenderer, T>["argTypes"]>,
  examples?: Record<string, Partial<NoInfer<T>>>,
): StoryAnnotations<ReactRenderer, T> {
  return {
    args: defaults,
    argTypes,
    parameters: { rules, docs: { description: { story: rules[0] } } },
    render: function Render(args) {
      const [, update, reset] = useArgs<T>();
      const playground = useRef<HTMLDivElement>(null);
      const id = useId();
      return (
        <>
          <div className="sample-playground" role="group" aria-label="Playground" ref={playground} tabIndex={-1}>
            <div className="sample-caption">
              Playground
              <Button variant="text" onClick={() => reset()}>Reset</Button>
            </div>
            {render(args, update, id, false)}
          </div>
          {examples && (
            <section className="sample-examples" aria-label="Examples">
              <div className="sample-caption">Examples</div>
              <div className="sample-grid">
                {Object.entries(examples).map(([label, patch]) => (
                  <div className="sample-example" role="group" aria-label={label} key={label}>
                    <div className="sample-caption">
                      {label}
                      <Button
                        variant="text"
                        aria-label={`Try ${label} in playground`}
                        onClick={() => {
                          update({ ...defaults, ...patch });
                          playground.current?.focus({ preventScroll: true });
                          playground.current?.scrollIntoView({ block: "nearest" });
                        }}
                      >
                        Try <Icon name="arrow" size={14} />
                      </Button>
                    </div>
                    <Example initial={{ ...defaults, ...patch }} render={render} />
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      );
    },
  };
}
