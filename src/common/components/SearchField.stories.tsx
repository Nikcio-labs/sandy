import type { Meta } from "@storybook/react-vite";
import { SearchField } from "./SearchField";
import { frame, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Inputs",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const Search = specimen(
  {
    label: "Search sandboxes",
    placeholder: "Search sandboxes",
    wide: true,
    disabled: false,
    value: "",
  },
  [
    "Search has an explicit accessible name because the magnifier is decorative. Wide search fills the available row.",
  ],
  (args, update) => <SearchField {...args} onChange={(value) => update({ value })} />,
  undefined,
  {
    Compact: { wide: false },
    "With query": { value: "web" },
    Disabled: { disabled: true, value: "web" },
  },
);
