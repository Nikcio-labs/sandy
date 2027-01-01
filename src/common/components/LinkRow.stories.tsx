import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Badge } from "./Badge";
import Icon, { iconNames, type IconName } from "./Icon";
import { LinkRow as Row } from "./LinkRow";
import { Panel } from "./Panel";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Actions",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const LinkRow = specimen(
  {
    label: "Kit providers",
    description: "Choose sources for agents and tools",
    icon: "kit" as IconName | "none",
    badge: "",
    disabled: false,
    onClick: fn(),
  },
  [
    "Full-width navigation row inside a panel card, pairing a leading icon or avatar with a title, optional description, optional trailing status, and a chevron.",
  ],
  ({ label, description, icon, badge, disabled, onClick }) => (
    <Panel>
      <Row
        leading={icon !== "none" ? <Icon name={icon} size={20} /> : undefined}
        description={description || undefined}
        trailing={badge ? <Badge variant="accent">{badge}</Badge> : undefined}
        disabled={disabled}
        onClick={onClick}
      >
        {label}
      </Row>
    </Panel>
  ),
  { icon: select("none", ...iconNames) },
  {
    "With description": {
      label: "Secrets",
      description: "Manage credentials by sandbox or globally",
      icon: "key",
    },
    Compact: {
      label: "Advanced",
      description: "",
      icon: "terminal",
    },
    "With trailing badge": {
      label: "github",
      description: "Remote server · https://api.github.com/mcp",
      icon: "mcp",
      badge: "Connected",
    },
    Disabled: {
      label: "Sandbox settings",
      description: "Finish setup before changing defaults",
      icon: "settings",
      disabled: true,
    },
  },
);
