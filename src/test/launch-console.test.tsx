import { describe, expect, it } from "vite-plus/test";
import {
  MAX_CONSOLE_LINE_CHARS,
  MAX_CONSOLE_LINES,
  appendConsoleLines,
  sanitizeConsoleLine,
} from "../common/hooks/useLaunchProgress";
import { ActionTimeoutError, withActionTimeout } from "../common/lib/actionTimeout";

describe("launch console bounds and sanitization", () => {
  it("strips ANSI CSI/OSC escapes, bidi spoofing controls, and keeps final \\r progress frame", () => {
    const styled = "\u001b[32mBuilding\u001b[0m \u001b]8;;https://evil.example\u0007link\u001b]8;;\u0007";
    expect(sanitizeConsoleLine(styled)).toBe("Building link");

    const progress = "Downloading 10%\rDownloading 50%\rDownloading 100%";
    expect(sanitizeConsoleLine(progress)).toBe("Downloading 100%");

    const bidi = "safe\u202Egnp.exe\u202C\u0007";
    expect(sanitizeConsoleLine(bidi)).toBe("safegnp.exe");
  });

  it("caps single line length keeping head and tail", () => {
    const huge = `HEAD-${"x".repeat(MAX_CONSOLE_LINE_CHARS * 2)}-TAIL`;
    const clean = sanitizeConsoleLine(huge);
    expect(clean.length).toBeLessThanOrEqual(MAX_CONSOLE_LINE_CHARS + 1);
    expect(clean.startsWith("HEAD-")).toBe(true);
    expect(clean.endsWith("-TAIL")).toBe(true);
  });

  it("retains the newest MAX_CONSOLE_LINES lines across large batches", () => {
    const firstBatch = Array.from({ length: 800 }, (_, i) => `line-${i + 1}`);
    const afterFirst = appendConsoleLines([], firstBatch);
    expect(afterFirst).toHaveLength(800);

    const secondBatch = Array.from({ length: 500 }, (_, i) => `line-${801 + i}`);
    const afterSecond = appendConsoleLines(afterFirst, secondBatch);
    expect(afterSecond).toHaveLength(MAX_CONSOLE_LINES);
    expect(afterSecond[0]).toBe("line-301");
    expect(afterSecond[afterSecond.length - 1]).toBe("line-1300");

    const giantBatch = Array.from({ length: 5_000 }, (_, i) => `burst-${i + 1}`);
    const afterGiant = appendConsoleLines(afterSecond, giantBatch);
    expect(afterGiant).toHaveLength(MAX_CONSOLE_LINES);
    expect(afterGiant[0]).toBe("burst-4001");
    expect(afterGiant[afterGiant.length - 1]).toBe("burst-5000");
  });

  it("enforces the total launch timeout even while activity keeps arriving", async () => {
    let timer: ReturnType<typeof setInterval> | undefined;
    try {
      await expect(
        withActionTimeout(
          500,
          "idle timeout",
          (reportActivity) => {
            timer = setInterval(reportActivity, 10);
            return new Promise<string>(() => {});
          },
          { timeoutMs: 60, message: "total timeout reached" },
        ),
      ).rejects.toThrow(new ActionTimeoutError("total timeout reached"));
    } finally {
      clearInterval(timer);
    }
  });
});
