import type { Meta } from "@storybook/react-vite";
import theme from "../../styles/theme.css?raw";
import Icon, { iconNames } from "../../common/components/Icon";
import "./gallery.css";

export default {
  title: "Foundations",
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Sandy’s visual foundation: design tokens from `src/styles/theme.css`, typography in context, and every icon in the shared registry.",
      },
    },
  },
} satisfies Meta;

// Keep new properties visible even when they don't have a custom specimen.
function Tokens({ colors }: { colors: boolean }) {
  const styles = getComputedStyle(document.documentElement);
  const names = new Set([...theme.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]));
  return (
    <section className="specimens">
      <h1>{colors ? "Palette" : "Design tokens"}</h1>
      <div className="token-grid">
        {[...names].map((name) => {
          const value = styles.getPropertyValue(name).trim();
          if (CSS.supports("color", value) !== colors) return null;
          return (
            <div className="token" key={name}>
              {colors && <div className="swatch" style={{ backgroundColor: value }} />}
              {name.startsWith("--radius") && (
                <div className="swatch" style={{ borderRadius: value }} />
              )}
              {name.startsWith("--shadow") && (
                <div className="swatch" style={{ boxShadow: value }} />
              )}
              {name.startsWith("--space") && <div className="measure" style={{ width: value }} />}
              {name === "--focus-ring" && <div className="swatch" style={{ outline: value }} />}
              <strong>{name}</strong>
              <code>{value}</code>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export const Palette = () => <Tokens colors />;
export const DesignTokens = () => <Tokens colors={false} />;
export const Typography = () => (
  <section className="specimens">
    <h1>Your sandboxes</h1>
    <h2>Bring your project</h2>
    <h3>Choose an agent or workload</h3>
    <p>Save an environment with an agent and compatible mixins, then reuse it here.</p>
    <p className="help">Choose a project folder or start without one.</p>
    <code>/home/user/projects/web</code>
  </section>
);
export const Icons = () => (
  <section className="specimens">
    <h1>Icons</h1>
    <div className="token-grid">
      {iconNames.map((name) => (
        <div className="actions" key={name}>
          <Icon name={name} />
          <code>{name}</code>
        </div>
      ))}
    </div>
  </section>
);
