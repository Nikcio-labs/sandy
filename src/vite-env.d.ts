declare module "*.css";

declare module "*.css?raw" {
  const css: string;
  export default css;
}

declare module "*.png" {
  const src: string;
  export default src;
}

declare module "*.svg" {
  const src: string;
  export default src;
}

declare module "virtual:sandy-usage" {
  export interface UsageEntry {
    file: string;
    area: string;
    areaLabel: string;
  }

  export interface TokenUsage {
    files: UsageEntry[];
    aliases: string[];
  }

  export interface SymbolUsage {
    files: UsageEntry[];
  }

  export interface UsageReport {
    tokens: Record<string, TokenUsage>;
    components: Record<string, SymbolUsage>;
    icons: Record<string, UsageEntry[]>;
    classes: Record<string, UsageEntry[]>;
  }

  const usage: UsageReport;
  export default usage;
}
