import type { Meta } from "@storybook/react-vite";
import { Badge } from "./Badge";
import { OptionCard, OptionCardBody, OptionCardTitle } from "./OptionCard";
import InfoTip from "./InfoTip";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Selection",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const ChoiceCards = specimen(
  {
    variant: "option" as "option" | "tool",
    type: "radio" as "radio" | "checkbox",
    first: true,
    second: false,
    disabled: false,
    description: "Choose which tools to install.",
    customBody: false,
    trailing: false,
  },
  [
    "Each card is a label wrapping a real native radio or checkbox input; the input is visually hidden but keeps keyboard, form, and screen-reader semantics.",
    "The whole card is clickable, and focus-within draws the focus ring on the card.",
    "Radio cards in the same group share a name so choosing one deselects the rest; checkbox cards toggle independently.",
    "Checked cards add .selected (with the brand border and check mark), and disabled inputs block changes.",
  ],
  ({ variant, type, first, second, disabled, description, customBody, trailing }, update, id) => {
    const radio = type === "radio";
    return (
      <div
        className={`options grid gap-3 ${variant === "tool" ? "max-w-[380px] grid-cols-[minmax(0,1fr)]" : "grid-cols-2 max-narrow:grid-cols-1"}`}
        role="group"
        aria-label="Tools"
      >
        <OptionCard
          variant={variant}
          type={type}
          name={id}
          title="Node.js / PNPM"
          description={description}
          trailing={
            trailing && <InfoTip label="Includes the Node.js runtime and PNPM package manager." />
          }
          checked={first}
          disabled={disabled}
          onChange={(checked) => update({ first: checked, ...(radio ? { second: false } : {}) })}
        >
          {customBody ? (
            <OptionCardBody>
              <OptionCardTitle>
                <strong>Node.js / PNPM</strong>
                <Badge variant="accent">Recommended</Badge>
              </OptionCardTitle>
            </OptionCardBody>
          ) : null}
        </OptionCard>
        <OptionCard
          variant={variant}
          type={type}
          name={id}
          title="Rust / cargo"
          checked={radio ? !first : second}
          disabled={disabled}
          onChange={(checked) => update(radio ? { first: !checked } : { second: checked })}
        />
      </div>
    );
  },
  {
    variant: select("option", "tool"),
    type: select("radio", "checkbox"),
    second: { if: { arg: "type", eq: "checkbox" } },
    description: { if: { arg: "customBody", truthy: false } },
  },
  {
    Checkbox: { type: "checkbox", first: true, second: true },
    "Tool cards": { variant: "tool", type: "checkbox" },
    "Custom content": { customBody: true, trailing: true },
    Disabled: { disabled: true },
  },
);
