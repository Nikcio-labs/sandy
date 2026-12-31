import { useEffect, useState } from "react";

const THEME = {
  bg: "#ffffff",
  fg: "#24231f",
  accent: "#b7460c",
  muted: "#5e5c55",
  surface: "#f8f7f4",
  border: "#d4d0c6",
};

function xmlSafeSvg(svg: string): string {
  let out = "";
  for (const char of svg) {
    const code = char.codePointAt(0)!;
    const valid =
      code === 0x9 ||
      code === 0xa ||
      code === 0xd ||
      (code >= 0x20 && code <= 0xd7ff) ||
      (code >= 0xe000 && code <= 0xfffd) ||
      (code >= 0x10000 && code <= 0x10ffff);
    out += valid ? char : "\uFFFD";
  }
  return out;
}

function svgToDataUrl(svg: string): string {
  const bytes = new TextEncoder().encode(xmlSafeSvg(svg));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

export function MermaidBlock({ code }: { code: string }) {
  const [state, setState] = useState<{ src: string | null; error: string | null }>({
    src: null,
    error: null,
  });

  useEffect(() => {
    let active = true;
    void import("beautiful-mermaid")
      .then(({ renderMermaidSVG }) => {
        if (!active) return;
        const svg = renderMermaidSVG(code, THEME);
        setState({ src: svgToDataUrl(svg), error: null });
      })
      .catch((failure: unknown) => {
        if (!active) return;
        setState({
          src: null,
          error: failure instanceof Error ? failure.message : String(failure),
        });
      });
    return () => {
      active = false;
    };
  }, [code]);

  if (state.error) {
    return (
      <figure className="md-mermaid md-mermaid-error">
        <figcaption>Mermaid diagram could not be rendered: {state.error}</figcaption>
        <pre tabIndex={0}>
          <code>{code}</code>
        </pre>
      </figure>
    );
  }

  if (!state.src) {
    return (
      <figure className="md-mermaid">
        <span className="spinner" role="status" aria-label="Rendering diagram" />
      </figure>
    );
  }

  return (
    <figure className="md-mermaid">
      <img className="md-mermaid-img" src={state.src} alt="Mermaid diagram" />
    </figure>
  );
}
