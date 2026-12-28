import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { connect } from "../../domain/desktop";
import "@xterm/xterm/css/xterm.css";

type Session = Awaited<ReturnType<typeof connect>>;

// xterm creates styles for character dimensions and ANSI colors at runtime. Give just its renderer Tauri's per-page style nonce.
function rendererDocument() {
  const nonce = document.querySelector<HTMLMetaElement>('meta[name="terminal-style"]')?.nonce;
  if (!nonce) return document;
  return new Proxy(document, {
    get(target, key): unknown {
      if (key === "createElement")
        return (tag: string) => {
          const element = target.createElement(tag);
          if (tag === "style") element.nonce = nonce;
          return element;
        };
      const value: unknown = Reflect.get(target, key, target);
      if (typeof value !== "function") return value;
      return (...args: unknown[]): unknown => Reflect.apply(value, target, args);
    },
  });
}

export default function Console({
  name,
  chat = false,
  active,
}: {
  name: string;
  chat?: boolean;
  active: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const terminal = useRef<Terminal | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [ended, setEnded] = useState("");
  const [opening, setOpening] = useState(true);
  const [agent, setAgent] = useState<string | null>(null);

  useEffect(() => {
    const node = container.current;
    if (!node) return;
    let disposed = false;
    let session: Session | undefined;
    let queuedInput = "";
    const term = new Terminal({
      documentOverride: rendererDocument(),
      fontSize: 14,
      fontFamily: "ui-monospace, Consolas, monospace",
      cursorBlink: true,
      scrollback: 10000,
      smoothScrollDuration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 70,
      screenReaderMode: true,
      theme: { background: "#24231f", foreground: "#faf9f6", cursor: "#ffcd84" },
      linkHandler: { activate: () => {} },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(node);
    terminal.current = term;
    term.textarea?.setAttribute("aria-label", chat ? "Chat input" : "Terminal input");
    // Let keyboard users leave the PTY while preserving Tab completion and Escape for remote applications.
    term.attachCustomKeyEventHandler((event) => !(event.key === "Tab" && event.shiftKey));
    const resize = () => {
      if (node.clientWidth && node.clientHeight) fit.fit();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(node);

    function disconnect() {
      if (session) void session.close().catch(() => {});
      session = undefined;
    }

    const finish = (error: unknown) => {
      disconnect();
      if (!disposed) {
        setOpening(false);
        setEnded(String(error));
      }
    };

    const input = term.onData((data) => {
      if (session) void session.write(data).catch(finish);
      else queuedInput += data;
    });

    const start = async () => {
      if (disposed) return;
      resize();
      setEnded("");
      setOpening(true);
      session = await connect(name, chat, term.cols, term.rows);
      if (disposed) return disconnect();
      setAgent(session.agent);
      setOpening(false);
      term.onResize(({ cols, rows }) => {
        void session?.resize(cols, rows).catch(finish);
      });
      // Chat has focus before the remote probe completes. Enqueue early keystrokes before yielding to newer input.
      void session.resize(term.cols, term.rows).catch(finish);
      if (queuedInput) void session.write(queuedInput).catch(finish);
      queuedInput = "";
      while (!disposed && session) {
        const bytes = await session.read();
        if (disposed || !session) return;
        if (!bytes.length) return finish("Session ended.");
        await new Promise<void>((resolve) => term.write(bytes, resolve));
      }
    };
    // StrictMode can discard a mount before the first frame; don't attach a second agent.
    const frame = requestAnimationFrame(() => {
      void start()
        .catch(finish)
        .finally(() => input.dispose());
    });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      disconnect();
      observer.disconnect();
      terminal.current = null;
      term.dispose();
    };
  }, [name, chat, attempt]);

  useEffect(() => {
    if (active) terminal.current?.focus();
  }, [active, attempt]);

  return (
    <section
      hidden={!active}
      className="desktop-console"
      aria-label={chat ? "Agent chat" : "SSH terminal"}
    >
      <div className="desktop-screen">
        <div className="desktop-terminal" ref={container} />
      </div>
      <div className="desktop-status">
        <span role="status" title={ended}>
          {ended || (opening ? "Connecting…" : agent ? `Chat · ${agent}` : `SSH · ${name}.sbx`)}
        </span>
        {ended ? (
          <button className="btn small" onClick={() => setAttempt(attempt + 1)}>
            Reconnect
          </button>
        ) : (
          <span>Shift + Tab to leave</span>
        )}
      </div>
    </section>
  );
}
