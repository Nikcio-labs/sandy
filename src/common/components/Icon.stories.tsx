import type { Meta } from "@storybook/react-vite";
import Icon, { iconNames } from "./Icon";

export default {
  title: "Foundations",
  tags: ["autodocs"],
} satisfies Meta;

function IconsView() {
  return (
    <section className="grid min-w-0 gap-7 p-8 max-[700px]:p-5">
      <p className="m-0 max-w-none text-body-sm leading-[1.6] text-muted">
        {iconNames.length} icons from the shared registry in{" "}
        <code>src/common/components/Icon.tsx</code>, rendered at the default 22px size with each
        icon’s configured stroke weight.
      </p>
      <div className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(118px,100%),1fr))] gap-3">
        {iconNames.map((name) => (
          <div
            className="flex min-w-0 flex-col items-center gap-2 rounded-lg border border-line bg-surface px-2 py-3.5 text-center"
            key={name}
          >
            <span className="grid size-[42px] place-items-center rounded-md bg-surface-sunken text-ink">
              <Icon name={name} />
            </span>
            <code className="text-[12.5px] text-muted [overflow-wrap:anywhere]">{name}</code>
          </div>
        ))}
      </div>
    </section>
  );
}

export const Icons = {
  parameters: {
    docs: {
      description: {
        story:
          "Every icon in the shared registry, shown on a consistent tile with its code name so reviewers can compare marks and pick the right one.",
      },
    },
  },
  render: () => <IconsView />,
};
