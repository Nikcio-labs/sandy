import type { Meta } from "@storybook/react-vite";
import Icon, { iconNames } from "./Icon";
import "../../test/stories/foundations.css";

export default {
  title: "Foundations",
  tags: ["autodocs"],
} satisfies Meta;

function IconsView() {
  return (
    <section className="foundations">
      <p className="foundations-caption">
        {iconNames.length} icons from the shared registry in{" "}
        <code>src/common/components/Icon.tsx</code>, rendered at the default 22px size with each
        icon’s configured stroke weight.
      </p>
      <div className="foundations-icon-grid">
        {iconNames.map((name) => (
          <div className="foundations-icon-tile" key={name}>
            <span className="foundations-icon-glyph">
              <Icon name={name} />
            </span>
            <code>{name}</code>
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
