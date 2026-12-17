import { Description, Stories, Subtitle, Title } from "@storybook/addon-docs/blocks";

export default function DocsPage() {
  return (
    <>
      <Title />
      <Subtitle />
      <Description of="meta" />
      <Stories />
    </>
  );
}
