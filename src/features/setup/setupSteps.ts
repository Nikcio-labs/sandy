import type { CheckExplanation, SetupStatus } from "../../domain/sandbox";
import { login, openInstallerTerminal } from "../../domain/sandbox";

export interface SetupStep {
  id: string;
  /** Circle label in the step dots; also the screen-reader name. */
  label: string;
  title: string;
  description: string;
  /**
   * Short what-to-do lines shown while the step runs outside Sandy (the
   * terminal install). Kept to three short lines so the window never
   * scrolls.
   */
  guide?: string[];
  action: string;
  isDone: (status: SetupStatus | null) => boolean;
  /**
   * The check could not answer (its tri-state value is null). That is neither
   * a confirmed miss nor evidence the user must act, so setup neither asks
   * them to redo the step nor presents it as failed.
   */
  isUnavailable?: (status: SetupStatus | null) => boolean;
  /** Copy and the CLI's own explanation for the unavailable card. */
  unavailable?: {
    title: string;
    explanation: (status: SetupStatus | null) => CheckExplanation | null | undefined;
  };
  run: () => Promise<string | void>;
}

export const SETUP_STEPS: SetupStep[] = [
  {
    id: "install",
    label: "Install sbx",
    title: "Install the sbx CLI",
    description: "Sandy uses the Docker Sandboxes CLI to run sandboxes on your computer.",
    guide: [
      "The installer opens in a terminal.",
      "Enter your password if it is requested.",
      "When it prints “Install finished.”, click Check install.",
    ],
    action: "Install sbx",
    isDone: (status) => !!status?.sbxInstalled,
    // The install runs in a visible terminal: sudo and winget prompts need a
    // real console the user can answer, so Sandy cannot capture it.
    run: openInstallerTerminal,
  },
  {
    id: "login",
    label: "Sign in",
    title: "Sign in to Docker",
    description:
      "Your browser opens to connect your Docker account. Sandy picks up the result and sets up SSH access for you.",
    action: "Sign in",
    // Only a confirmed verdict is done: null means the check was unavailable,
    // not that the user signed out.
    isDone: (status) => status?.signedIn === true,
    isUnavailable: (status) => status?.signedIn === null,
    unavailable: {
      title: "Couldn’t check your Docker sign-in",
      explanation: (status) => status?.authExplanation,
    },
    run: login,
  },
];

export function isSetupComplete(status: SetupStatus | null) {
  return SETUP_STEPS.every((step) => step.isDone(status));
}

/**
 * Whether a confirmed step still needs the user. An unavailable check is not
 * confirmed work: boot hands off to the main window instead of treating a
 * daemon hiccup as a sign-out, and Settings reports the failure.
 */
export function needsSetup(status: SetupStatus | null) {
  return (
    status !== null &&
    SETUP_STEPS.some((step) => !step.isDone(status) && !step.isUnavailable?.(status))
  );
}
