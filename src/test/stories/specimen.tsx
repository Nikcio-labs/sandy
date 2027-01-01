import type { Decorator, ReactRenderer } from "@storybook/react-vite";
import type { StoryAnnotations } from "storybook/internal/types";
import { useArgs } from "storybook/preview-api";
import { useId, useRef, useState, type ReactElement } from "react";
import { Button } from "../../common/components/Button";
import Icon from "../../common/components/Icon";

export const frame: Decorator = (Story, { title, name, viewMode }) => (
  <div className="sample mx-auto my-8 w-[calc(100%-48px)] max-w-[880px] rounded-window border border-line bg-surface p-7 shadow-panel max-[640px]:my-4 max-[640px]:w-[calc(100%-24px)] max-[640px]:p-[18px]">
    {viewMode === "story" && (
      <div className="mb-6 text-meta font-semibold text-muted [&_span]:text-brand-dark">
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
  const description =
    rules.length > 1
      ? `${rules[0]}\n\n${rules
          .slice(1)
          .map((line) => `- ${line}`)
          .join("\n")}`
      : rules[0];
  return {
    args: defaults,
    argTypes,
    parameters: { docs: { description: { story: description } } },
    render: function Render(args) {
      const [, update, reset] = useArgs<T>();
      const playground = useRef<HTMLDivElement>(null);
      const id = useId();
      return (
        <>
          <div className="sample-playground" role="group" aria-label="Playground" ref={playground} tabIndex={-1}>
            <div className="mb-3 flex items-center justify-between gap-2 text-label font-semibold text-ink [&_.textbtn_.icon]:-rotate-90">
              Playground
              <Button variant="text" onClick={() => reset()}>Reset</Button>
            </div>
            {render(args, update, id, false)}
          </div>
          {examples && (
            <section className="mt-6 border-t border-line pt-5" aria-label="Examples">
              <div className="mb-3 flex items-center justify-between gap-2 text-label font-semibold text-ink">
                Examples
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,232px),1fr))] gap-3 has-[.status-slot,.options,.panehead,.steps,.pagehead,.launch-console,.appdialog,.panel,.pane-demo,.linkrow,.empty,.command,.details,.dunes,.actionbar,[data-slot=drawer]]:grid-cols-[minmax(0,1fr)]">
                {Object.entries(examples).map(([label, patch]) => (
                  <div
                    className="sample-example min-w-0 rounded-lg border border-line px-4 pb-5 pt-3"
                    role="group"
                    aria-label={label}
                    key={label}
                  >
                    <div className="mb-3 flex items-center justify-between gap-2 text-meta font-semibold text-muted [&_.textbtn_.icon]:-rotate-90">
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
