export const PROPERTY_REPORT_TYPE = "sandy-properties";

export const PROPERTY_EVENTS = {
  RESULT: "sandy/properties/result",
  ERROR: "sandy/properties/error",
  RERUN: "sandy/properties/rerun",
} as const;

export interface PropertyCheckNode {
  message: string;
  html?: string;
  selector?: string;
}

export interface PropertyCheckResult {
  id: string;
  title: string;
  rule: string;
  scope: "component" | "global";
  checked: number;
  nodes: PropertyCheckNode[];
}

export interface PropertyReport {
  storyId: string;
  violations: PropertyCheckResult[];
  passes: PropertyCheckResult[];
}
