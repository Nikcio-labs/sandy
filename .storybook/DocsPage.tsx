/// <reference types="vite/client" />
import { useContext } from "react";
import {
  Description,
  DocsContext,
  Markdown,
  Stories,
  Subtitle,
  Title,
} from "@storybook/addon-docs/blocks";
import { properties } from "../src/test/stories/properties";

const guides = import.meta.glob<string>("../docs/features/*.md", {
  eager: true,
  query: "?raw",
  import: "default",
});

function WindowGuide({ guide }: { guide: string }) {
  const stories = useContext(DocsContext).componentStories();
  const rules = Object.entries(properties).filter(([, property]) =>
    stories.some(({ id }) => id === property.story),
  );
  // Each window needs its own document for the desktop bridge, dialogs and keyboard shortcuts.
  const links = stories.map(({ name, id, parameters }) => {
    const docs = parameters.docs as { description?: { story?: string } };
    return `- [${name}](?path=/story/${id}) — ${docs.description?.story ?? ""}`;
  });
  const behavior = guide
    .replace(/^# .+\n/, "")
    .split(/^## (?:Testing notes|Verification|Dependencies|Release signing)$/m)[0]
    .replace(
      /\]\(([\w-]+)\.md(?:#[^)]+)?\)/g,
      (_, section: string) =>
        `](?path=/docs/windows-${section === "mcp" ? "mcp-servers" : section}--docs)`,
    );
  return (
    <>
      <Title />
      <Description of="meta" />
      <Markdown>{`## Tested properties

${rules.map(([key, { rule, story }]) => `- [${key}](?path=/story/${story}) — ${rule}\n\n  \`pnpm test:properties both ${key}\``).join("\n")}

## Live states

${links.join("\n")}

## How it works

${behavior}`}</Markdown>
    </>
  );
}

export default function DocsPage() {
  const { title } = useContext(DocsContext).storyById();
  if (title.startsWith("Windows/")) {
    const section = title.split("/")[1].toLowerCase().split(" ")[0];
    return <WindowGuide guide={guides[`../docs/features/${section}.md`]} />;
  }
  return (
    <>
      <Title />
      <Subtitle />
      <Description of="meta" />
      <Stories />
    </>
  );
}
