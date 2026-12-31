import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import Icon from "../../common/components/Icon";
import { copyText } from "../../common/lib/clipboard";
import { connect } from "../../domain/desktop";
import "@xterm/xterm/css/xterm.css";

type Session = Awaited<ReturnType<typeof connect>>;

// xterm creates styles for character dimensions and ANSI colors at runtime. Give just its renderer Tauri's per-page style nonce. Older WebKit exposes HTMLElement.nonce only on link/script/style elements, so read the nonce from content as well.
function rendererDocument() {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="terminal-style"]');
  const nonce = meta?.nonce || meta?.content || meta?.getAttribute("nonce");
  if (!nonce) return document;
  return new Proxy(document, {
    get(target, key): unknown {
      if (key === "createElement")
        return (tag: string) => {
          const element = target.createElement(tag);
          if (tag === "style") {
            element.nonce = nonce;
            element.setAttribute("nonce", nonce);
          }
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
  onLeave,
}: {
  name: string;
  chat?: boolean;
  active: boolean;
  onLeave: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const terminal = useRef<Terminal | null>(null);
  const reconnect = useRef<HTMLButtonElement>(null);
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
    term.attachCustomKeyEventHandler((event) => {
      if (event.altKey || event.metaKey || event.isComposing) return true;
      // screenReaderMode leaves keydown uncancelled, so a focused console would otherwise lose Tab and Shift+Tab to browser focus navigation.
      if (event.key === "Tab" && !event.ctrlKey) {
        event.preventDefault();
        return true;
      }
      if (event.key === "F6" && !event.ctrlKey) {
        event.preventDefault();
        if (event.type === "keydown") onLeave();
        return false;
      }
      // Some webviews treat Ctrl+C as Copy or report a control character instead of a letter.
      // In Chat, Ctrl+C copies selected text (if any) instead of terminating the agent session.
      if (
        event.ctrlKey &&
        !event.shiftKey &&
        (event.code === "KeyC" || event.key.toLowerCase() === "c")
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (event.type === "keydown") {
          if (chat) {
            if (term.hasSelection()) void copyText(term.getSelection()).catch(() => {});
          } else {
            term.input("\x03");
          }
        }
        return false;
      }
      return true;
    });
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
      if (disposed || term.options.disableStdin) return;
      disconnect();
      term.options.disableStdin = true;
      term.write("\x1b[?25l");
      setOpening(false);
      setEnded(String(error));
    };

    const flush = () => {
      if (!session || !queuedInput) return;
      void session.write(queuedInput).catch(finish);
      queuedInput = "";
    };
    const input = term.onData((data) => {
      // A single TUI frame can query dozens of terminal capabilities. Return the replies together rather than queuing an IPC round trip per color ahead of user input.
      if (session && !queuedInput) queueMicrotask(flush);
      queuedInput += data;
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
      flush();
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
  }, [name, chat, attempt, onLeave]);

  useEffect(() => {
    if (!active) return;
    if (reconnect.current) reconnect.current.focus();
    else terminal.current?.focus();
  }, [active, attempt]);

  useEffect(() => {
    if (ended && document.activeElement === terminal.current?.textarea) reconnect.current?.focus();
  }, [ended]);

  return (
    <section
      hidden={!active}
      className="desktop-console"
      aria-label={chat ? "Agent chat" : "SSH terminal"}
    >
      <div className="desktop-screen" hidden={!!ended}>
        <div className="desktop-terminal" ref={container} />
      </div>
      {ended && (
        <div className="desktop-disconnected">
          <span className="empty-icon" aria-hidden="true">
            <Icon name="terminal" size={24} />
          </span>
          <h2>{chat ? "Chat disconnected" : "Terminal disconnected"}</h2>
          <p>{ended}</p>
          <button
            ref={reconnect}
            type="button"
            className="btn primary"
            onClick={() => {
              setEnded("");
              setAttempt(attempt + 1);
            }}
          >
            Reconnect
          </button>
        </div>
      )}
      <div className="desktop-status">
        <span role="status" title={ended}>
          {ended || (opening ? "Connecting…" : agent ? `Chat · ${agent}` : `SSH · ${name}.sbx`)}
        </span>
        {!ended && <span>F6 to leave</span>}
      </div>
    </section>
  );
}
