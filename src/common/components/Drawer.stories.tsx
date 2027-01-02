import type { Meta } from "@storybook/react-vite";
import { useRef, useState } from "react";
import { Badge } from "./Badge";
import { Button } from "./Button";
import {
  Drawer as SlideDrawer,
  DrawerBody,
  DrawerClose,
  DrawerHeader,
  DrawerTitle,
} from "./Drawer";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Layout",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

function DrawerPreview({
  title,
  subtitle,
  width,
  isExample,
}: {
  title: string;
  subtitle: string;
  width: "narrow" | "wide";
  isExample: boolean;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <div
      className={
        isExample
          ? "flex flex-col gap-4"
          : "relative flex min-h-[220px] flex-col gap-4 overflow-hidden"
      }
    >
      {!isExample && (
        <div>
          <Button ref={triggerRef} onClick={() => setOpen(true)}>
            Open slide-over drawer
          </Button>
        </div>
      )}
      <SlideDrawer
        open
        inline
        onClose={() => undefined}
        className={width === "wide" ? "w-full" : undefined}
      >
        <DrawerHeader>
          <div className="flex min-w-0 flex-col gap-0.5">
            <DrawerTitle>{title}</DrawerTitle>
            {subtitle && <code className="truncate text-micro text-muted">{subtitle}</code>}
          </div>
          <DrawerClose label="Close drawer" />
        </DrawerHeader>
        <DrawerBody className="gap-3 p-4">
          <div className="flex flex-wrap gap-1.5">
            <Badge>Environment schema v1</Badge>
            <Badge variant="accent">Draft</Badge>
          </div>
          <p className="m-0 text-body-sm text-muted">
            Secondary configuration and raw file editing open beside the active page without losing scroll position.
          </p>
        </DrawerBody>
      </SlideDrawer>
      {!isExample && (
        <SlideDrawer
          open={open}
          onClose={() => setOpen(false)}
          returnFocusRef={triggerRef}
          backdropLabel="Close drawer"
          className={width === "wide" ? "w-[min(720px,calc(100%-32px))]" : undefined}
        >
          <DrawerHeader>
            <div className="flex min-w-0 flex-col gap-0.5">
              <DrawerTitle>{title}</DrawerTitle>
              {subtitle && <code className="truncate text-micro text-muted">{subtitle}</code>}
            </div>
            <DrawerClose label="Close drawer" />
          </DrawerHeader>
          <DrawerBody className="gap-3 p-4">
            <p className="m-0 text-body-sm text-muted">
              Press Escape or click outside to close and return focus to the trigger button.
            </p>
          </DrawerBody>
        </SlideDrawer>
      )}
    </div>
  );
}

export const Drawer = specimen(
  {
    title: "Advanced options",
    subtitle: "",
    width: "narrow" as "narrow" | "wide",
  },
  [
    "Drawer slides in from the right edge of its host pane with a soft backdrop, Escape dismissal, Tab focus trapping, optional focus containment, and focus restoration to the trigger.",
    "Use DrawerHeader, DrawerTitle, DrawerClose, and DrawerBody to compose secondary panes such as YAML editing or advanced template options.",
  ],
  (args, _update, _id, isExample) => <DrawerPreview {...args} isExample={isExample} />,
  { width: select("narrow", "wide") },
  {
    "Advanced options": { title: "Advanced options", width: "narrow" },
    "YAML editor sheet": {
      title: "Environment YAML",
      subtitle: "/home/user/.local/share/sandy/templates/web.yaml",
      width: "wide",
    },
  },
);
