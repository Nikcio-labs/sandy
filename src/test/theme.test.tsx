import { afterEach, describe, expect, it } from "vite-plus/test";
import "../styles/index.css";

function probe(className: string) {
  const element = document.createElement("div");
  element.className = className;
  document.body.appendChild(element);
  return getComputedStyle(element);
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("Tailwind v4 token-only theme", () => {
  it("exposes Sandy design tokens as utility classes", () => {
    const brand = probe("bg-brand text-surface rounded-window shadow-panel");
    expect(brand.backgroundColor).toBe("rgb(183, 70, 12)");
    expect(brand.color).toBe("rgb(255, 255, 255)");
    expect(brand.borderRadius).toBe("14px");
    expect(brand.boxShadow).not.toBe("none");

    const paper = probe("bg-paper text-ink border border-line");
    expect(paper.backgroundColor).toBe("rgb(250, 249, 246)");
    expect(paper.color).toBe("rgb(36, 35, 31)");
  });

  it("does not expose default Tailwind colors or radii outside Sandy tokens", () => {
    const unconfigured = probe("bg-red-500 text-slate-500 bg-blue-600 rounded-2xl shadow-xl");
    expect(unconfigured.backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(unconfigured.color).toBe("rgb(36, 35, 31)");
    expect(unconfigured.borderRadius).toBe("0px");
    expect(unconfigured.boxShadow).toBe("none");
  });
});
