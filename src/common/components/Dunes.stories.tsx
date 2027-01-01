import type { Meta } from "@storybook/react-vite";
import { ActionGroup } from "./ActionBar";
import { Button } from "./Button";
import { Dunes } from "./Dunes";
import { StatePill as Pill } from "./StatePill";
import { frame, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Identity",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const Sunrise = specimen(
  { awake: true },
  [
    "Dunes is a decorative illustration (aria-hidden=true); awake=true keeps the sun above the ridge and awake=false lowers it 36px.",
    "The inspector pairs Dunes with a StatePill and labeled Start/Open, Stop, Restart, and Remove actions; this story mirrors that pattern with a Stop/Start toggle, so state never relies on the illustration.",
    "The sun transition is 600ms and the shared reduced-motion rule removes it when prefers-reduced-motion: reduce.",
  ],
  ({ awake }, update) => (
    <div className="mx-auto grid w-full max-w-[420px] gap-3.5">
      <div className="overflow-hidden rounded-lg border border-line bg-paper [&_.dunes]:block">
        <Dunes awake={awake} />
      </div>
      <ActionGroup className="justify-between">
        <Pill state={awake ? "running" : "stopped"} />
        <Button size="small" onClick={() => update({ awake: !awake })}>
          {awake ? "Stop" : "Start"}
        </Button>
      </ActionGroup>
    </div>
  ),
  undefined,
  {
    Awake: { awake: true },
    Resting: { awake: false },
  },
);
