import type { LaunchProgress } from "../../domain/templates";

const launchPhaseLabels: Record<Exclude<LaunchProgress["kind"], "output">, string> = {
  preparing: "Preparing the sandbox environment…",
  authorizing: "Authorizing the kit source…",
  creating: "Creating the sandbox image and container…",
  starting: "Starting the sandbox…",
  ready: "Sandbox is ready.",
};

/** The user-facing status line for a launch phase; console output has none. */
export const launchPhaseLabel = (progress: LaunchProgress) =>
  progress.kind === "output" ? null : launchPhaseLabels[progress.kind];
