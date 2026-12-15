/**
 * Every routed pane reuses PaneHeader, so a long template or launch name is
 * clamped there too: the header keeps its height while the full name stays in
 * the heading text and in the hover tooltip.
 */

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { PaneHeader } from "../common/components/Pane";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";

let mounted: Mounted | null = null;

beforeAll(async () => {
  await desktopViewport();
});

afterEach(async () => {
  mounted?.unmount();
  mounted = null;
  await desktopViewport();
});

const shortName = "Web app";
const longName = "customer-support-evaluation-template-with-a-very-long-descriptive-name";

const renderHeader = (label: string) => {
  mounted?.unmount();
  mounted = mountApp(
    <div className="pane">
      <PaneHeader
        label={label}
        backLabel="Templates"
        actions={
          <>
            <button className="btn">Advanced</button>
            <button className="btn">Edit</button>
            <button className="btn">Launch</button>
          </>
        }
        onBack={() => {}}
      />
    </div>,
    installTauri(),
  );
  const heading = document.querySelector<HTMLElement>(".panehead .pane-title");
  expect(heading, "no pane heading").not.toBeNull();
  return heading!;
};

const headHeight = () =>
  document.querySelector<HTMLElement>(".panehead")!.getBoundingClientRect().height;

describe("pane header long labels", () => {
  it("keeps the full label as the heading text and title", async () => {
    const heading = renderHeader(longName);

    expect(page.getByRole("heading", { level: 2, name: longName }).element()).toBe(heading);
    expect(heading.textContent).toBe(longName);
    expect(heading.title).toBe(longName);
    expect(getComputedStyle(heading).whiteSpace).toBe("nowrap");
    expect(getComputedStyle(heading).textOverflow).toBe("ellipsis");
  }, 30_000);

  it("keeps the header height of a short label at 600x480", async () => {
    await page.viewport(600, 480);
    renderHeader(shortName);
    const short = headHeight();

    const heading = renderHeader(longName);
    const long = headHeight();

    // The template pane's actions already wrap at this width, so only the title
    // line could add height — and it must not.
    expect(getComputedStyle(heading).whiteSpace).toBe("nowrap");
    expect(Math.abs(long - short)).toBeLessThan(2);
    // Clipped by CSS, so the DOM still carries the whole name.
    expect(heading.scrollWidth).toBeGreaterThan(heading.clientWidth);
  }, 30_000);
});
