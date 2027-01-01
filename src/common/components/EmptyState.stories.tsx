import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { StatusLine } from "./ActionBar";
import { Button } from "./Button";
import { EmptyIcon, EmptyState as Empty } from "./EmptyState";
import Icon, { iconNames, type IconName } from "./Icon";
import { Panel } from "./Panel";
import { Spinner } from "./Progress";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Layout",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const EmptyState = specimen(
  {
    title: "Room for your next project",
    description: "Choose an agent and a project folder, or start without a host folder.",
    icon: "dune" as IconName,
    tone: "brand" as "brand" | "green" | "red",
    actionLabel: "Create sandbox",
    loading: false,
    onAction: fn(),
  },
  [
    "Empty states explain why nothing is listed and offer the single best next step. Use EmptyIcon for wizard and completion status tiles.",
  ],
  ({ title, description, icon, tone, actionLabel, loading, onAction }) => (
    <Panel>
      <Empty role={loading ? "status" : undefined}>
        {loading ? (
          <StatusLine className="m-0 justify-center">
            <Spinner /> {title}
          </StatusLine>
        ) : (
          <>
            <EmptyIcon tone={tone}>
              <Icon name={icon} size={28} />
            </EmptyIcon>
            <h3>{title}</h3>
            {description && <p>{description}</p>}
            {actionLabel && (
              <Button variant="primary" onClick={onAction}>
                {actionLabel}
              </Button>
            )}
          </>
        )}
      </Empty>
    </Panel>
  ),
  {
    icon: select(...iconNames),
    tone: select("brand", "green", "red"),
  },
  {
    "First run": {
      title: "A starting point worth keeping",
      description: "Save an environment with an agent and compatible mixins.",
      icon: "kit",
      actionLabel: "Create template",
    },
    "No matches": {
      title: "No matching sandboxes",
      description: "Try another state, name, agent, or workspace.",
      icon: "search",
      actionLabel: "Clear search",
    },
    Loading: {
      title: "Loading saved templates…",
      loading: true,
    },
    "Status icon tiles": {
      title: "Launch ready",
      description: "Green marks success and red marks failure in completion headers.",
      icon: "check",
      tone: "green",
      actionLabel: "",
    },
  },
);
