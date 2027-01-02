import type { Meta } from "@storybook/react-vite";
import { HelpText } from "./ActionBar";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { ErrorBanner } from "./ErrorBanner";
import { Panel as Card, PanelFooter, PanelHeader, PanelNotice } from "./Panel";
import { frame, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Layout",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const Panel = specimen(
  {
    title: "Saved on this computer",
    showHeader: true,
    showNotice: false,
    showFooter: true,
  },
  [
    "Panel is the rounded card surface used around lists, forms, and settings stacks. Pair it with PanelHeader, PanelNotice, and PanelFooter for consistent list rhythm.",
  ],
  ({ title, showHeader, showNotice, showFooter }) => (
    <Card>
      {showHeader && (
        <PanelHeader>
          <h2>{title}</h2>
          <Badge>2</Badge>
          <Button size="small">Add</Button>
        </PanelHeader>
      )}
      {showNotice && (
        <PanelNotice>
          <ErrorBanner title="Couldn’t refresh the list.">
            <p>Showing the last known items.</p>
          </ErrorBanner>
        </PanelNotice>
      )}
      <div className="p-5 max-narrow:p-3">
        <HelpText className="m-0">Panel body content sits directly on the warm surface card.</HelpText>
      </div>
      {showFooter && <PanelFooter>Showing 2 of 2 items</PanelFooter>}
    </Card>
  ),
  undefined,
  {
    "Plain surface": { showHeader: false, showNotice: false, showFooter: false },
    "With header & footer": { showHeader: true, showNotice: false, showFooter: true },
    "With notice": { showHeader: true, showNotice: true, showFooter: false },
  },
);
