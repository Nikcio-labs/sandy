import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { sandboxRows } from "../../../test/fixtures";
import { pending, screen } from "../../../test/stories/screen";

export default { title: "Windows/Dashboard/List states", component: App } satisfies Meta<
  typeof App
>;

export const Loading = screen(
  "ready",
  [],
  /Your sandboxes/,
  pending("sandboxes"),
  "The first list request reserves space for the rows and inspector.",
);
export const Empty = screen(
  "empty",
  [],
  /Room for your next project/,
  undefined,
  "Empty dashboard with no sandboxes, showing the Room for your next project prompt and Create sandbox action in place of the list.",
);
export const Unavailable = screen(
  "error",
  [],
  /Could not reach the sandbox daemon/,
  undefined,
  "Dashboard failed first load with the sandbox daemon unreachable, showing the load error status strip and Try again instead of sandbox rows.",
);
export const RefreshFailed = screen(
  "ready",
  ["Refresh sandboxes"],
  /Refresh unavailable/,
  (mock) => {
    let initial = true;
    mock.handle("sandboxes", () => {
      if (!initial) throw new Error("Refresh unavailable");
      initial = false;
      return sandboxRows;
    });
  },
  "A failed refresh preserves the last rows below the retry strip.",
);
export const SetupBanner = screen(
  "login",
  [],
  /Finish setting up Sandy/,
  undefined,
  "Signed-out users can still inspect the list and reopen setup.",
  "main",
);
export const RestartService = screen(
  "restart",
  [],
  /Restart service/,
  undefined,
  "Dashboard daemon-restart alert after an sbx CLI update while the service still runs the previous build, offering Restart service.",
);
export const ClipboardTip = screen(
  "clipboard",
  [],
  /Paste screenshots into agent chats/,
  undefined,
  "Dashboard with the one-time clipboard image-paste tip over the ready sandbox list, offering Open Settings and dismissal.",
);
