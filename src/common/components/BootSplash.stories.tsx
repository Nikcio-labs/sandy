import type { Meta } from "@storybook/react-vite";
import BootSplash from "./BootSplash";
import { frame, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Layout",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

const rules = [
  "The splash root is role=status with aria-live=polite; the SVG artwork and sheen are aria-hidden so only the status text is announced.",
  "With transparent, it adds splash-window-root to documentElement for CSP-safe root transparency and removes the class on unmount; the window entry applies it before the first render so the splash never flashes the paper background.",
  "The main-window view centers over --paper; the transparent splash-window view uses a frameless layout.",
  "Animations only run under prefers-reduced-motion: no-preference; reduced motion renders the completed static graphic.",
];
const splash = specimen({ transparent: false }, rules, (args) => (
  <div className="m-auto aspect-square w-[min(300px,100%)] overflow-hidden rounded-window border border-line bg-sky shadow-floating [&_.loading]:h-full [&_.loading]:min-h-0 [&_.loading]:p-0 [&_.splash-stage]:max-h-full [&_.splash-stage]:max-w-full">
    <BootSplash {...args} />
  </div>
));
export const Splash = {
  ...splash,
  // Transparent mode changes the document root, so isolate it from other Docs specimens.
  parameters: {
    ...splash.parameters,
    docs: {
      description: {
        story: `${rules[0]}\n\n${rules
          .slice(1)
          .map((line) => `- ${line}`)
          .join("\n")}`,
      },
      story: { inline: false, height: "440px" },
    },
  },
};
