import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      font: ["display", "body", "mono"],
      text: [
        "micro",
        "meta",
        "body-sm",
        "label",
        "body",
        "subhead",
        "heading",
        "title",
        "title-compact",
      ],
      spacing: [
        "xs",
        "sm",
        "md",
        "lg",
        "xl",
        "gutter",
        "btn-y",
        "btn-x",
        "btn-sm-y",
        "btn-sm-x",
        "field-y",
        "field-x",
        "rail",
      ],
      radius: ["sm", "md", "lg", "card", "window", "tile", "pill", "full"],
      shadow: ["panel", "floating", "dialog", "drawer"],
      ease: ["out", "enter"],
      leading: ["tight", "snug", "normal", "relaxed", "loose"],
      tracking: ["title", "heading", "subhead"],
    },
    classGroups: {
      duration: [{ duration: ["press", "hover", "panel", "sunrise", "0"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
