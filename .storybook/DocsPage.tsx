/// <reference types="vite/client" />
import { useContext, useEffect, useState } from "react";
import type { StoryObj } from "@storybook/react-vite";
import type { StoryIndex } from "storybook/internal/types";
import {
  Description,
  DocsContext,
  DocsStory,
  Heading,
  Markdown,
  Subtitle,
  Title,
} from "@storybook/addon-docs/blocks";
import { properties, windowProperties } from "../src/test/stories/properties";
import { MermaidDiagram } from "../src/test/stories/MermaidDiagram";
import { sheets } from "./order";

type DocSegment = { kind: "markdown"; content: string } | { kind: "mermaid"; content: string };

function splitMermaid(markdown: string): DocSegment[] {
  const segments: DocSegment[] = [];
  const pattern = /```mermaid\r?\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(markdown)) !== null) {
    const before = markdown.slice(lastIndex, match.index).trim();
    if (before) segments.push({ kind: "markdown", content: before });
    segments.push({ kind: "mermaid", content: match[1].trim() });
    lastIndex = pattern.lastIndex;
  }
  const rest = markdown.slice(lastIndex).trim();
  if (rest) segments.push({ kind: "markdown", content: rest });
  return segments;
}

const guides = import.meta.glob<string>("../docs/features/*.md", {
  eager: true,
  query: "?raw",
  import: "default",
});

function storyLink({
  name,
  id,
  parameters,
}: {
  name: string;
  id: string;
  parameters: { docs?: { description?: { story?: string } } };
}) {
  return `- [${name}](?path=/story/${id}) — ${parameters.docs?.description?.story ?? ""}`;
}

function WindowGuide({ guide }: { guide: string }) {
  const context = useContext(DocsContext);
  const stories = context.componentStories();
  const { title, id } = context.storyById();
  const [groups, setGroups] = useState<string>();
  // componentStories only lists this CSF file. Read nested flows from Storybook's own index without mounting their windows.
  useEffect(() => {
    const controller = new AbortController();
    async function readGroups() {
      const response = await fetch("./index.json", { signal: controller.signal });
      if (!response.ok) throw new Error(response.statusText);
      const index = (await response.json()) as StoryIndex;
      const nested = Object.values(index.entries).filter(
        (entry) => entry.type === "story" && entry.title.startsWith(`${title}/`),
      );
      const groups = new Map<string, string[]>();
      const flows = await Promise.all(nested.map(({ id }) => context.loadStory(id)));
      for (const flow of flows) {
        const group = flow.title.slice(title.length + 1);
        const links = groups.get(group) ?? [];
        links.push(storyLink(flow));
        groups.set(group, links);
      }
      if (!controller.signal.aborted)
        setGroups(
          [...groups].map(([group, links]) => `### ${group}\n\n${links.join("\n")}`).join("\n\n"),
        );
    }
    void readGroups().catch(() => {
      if (!controller.signal.aborted)
        setGroups("Could not load additional examples. Browse the groups in the sidebar.");
    });
    return () => controller.abort();
  }, [context, title]);
  const rules = windowProperties(id);
  // Each window needs its own document for the desktop bridge, dialogs and keyboard shortcuts.
  const links = stories.map(storyLink);
  const behavior = guide
    .replace(/^# .+\n/, "")
    .split(/^## (?:Testing notes|Verification|Dependencies|Release signing)$/m)[0]
    .replace(
      /\]\(([\w-]+)\.md(?:#[^)]+)?\)/g,
      (_, section: string) =>
        `](?path=/docs/windows-${section === "mcp" ? "mcp-servers" : section}--docs)`,
    );
  const segments = splitMermaid(behavior);
  return (
    <>
      <Title />
      <Description of="meta" />
      <Markdown>{`## Tested properties

${rules.map((key) => `- [${key}](?path=/story/${properties[key].story}) — ${properties[key].rule}\n\n  \`pnpm test:properties both ${key}\``).join("\n")}

${groups === undefined ? "Loading examples…" : "## Live states"}

${links.join("\n")}

${groups ?? ""}

## How it works`}</Markdown>
      {segments.map((segment, index) =>
        segment.kind === "mermaid" ? (
          <MermaidDiagram key={index} code={segment.content} />
        ) : (
          <Markdown key={index}>{segment.content}</Markdown>
        ),
      )}
    </>
  );
}

export default function DocsPage() {
  const context = useContext(DocsContext);
  const { title } = context.storyById();
  if (title.startsWith("Windows/")) {
    const section = title.split("/")[1].toLowerCase().split(" ")[0];
    return <WindowGuide key={section} guide={guides[`../docs/features/${section}.md`]} />;
  }
  const order = sheets[title.split("/").pop()!] ?? [];
  const rank = (name: string) => (order.includes(name) ? order.indexOf(name) : order.length);
  const stories = [...context.componentStories()].sort((a, b) => rank(a.name) - rank(b.name));
  return (
    <>
      <Title />
      {title === "Foundations" && (
        <>
          <Subtitle>Design tokens, typography, and icons</Subtitle>
          <Markdown>
            {
              "Sandy’s visual language: color tokens from `src/styles/theme.css` as swatches, non-color tokens grouped with live specimens, the app’s typography styles in context, and every icon in the shared registry."
            }
          </Markdown>
        </>
      )}
      <Heading>Stories</Heading>
      {stories.map((story) => (
        <DocsStory key={story.id} of={story.moduleExport as StoryObj} expanded __forceInitialArgs />
      ))}
    </>
  );
}
