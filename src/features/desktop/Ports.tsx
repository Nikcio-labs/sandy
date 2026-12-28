import { useCallback, useEffect, useState } from "react";
import { ErrorBanner } from "../../common/components/ErrorBanner";
import { ports } from "../../domain/desktop";

export function Ports({ name, hidden }: { name: string; hidden: boolean }) {
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState<string>();
  const [error, setError] = useState("");
  const [result, setResult] = useState("");

  const refresh = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      setList(await ports(name));
    } catch (failure) {
      setList(undefined);
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }, [name]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const change = async (data: FormData) => {
    const remote = Number(data.get("remote"));
    const host = Number(data.get("host") || remote);
    const publish = data.get("action") === "publish";
    setResult("");
    setBusy(true);
    setError("");
    try {
      await ports(name, { remote, host, publish });
      setResult(`${publish ? "Published" : "Unpublished"} 127.0.0.1:${host} → ${remote}/tcp`);
      await refresh();
    } catch (failure) {
      setError(String(failure));
      setBusy(false);
    }
  };

  return (
    <section hidden={hidden} className="desktop-content" aria-label="Ports">
      <h3>Publish a port</h3>
      <p>
        Run a service on 0.0.0.0 inside the sandbox. Access it on this computer at 127.0.0.1. TCP
        mappings persist after disconnecting.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy)
            void change(
              new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter),
            );
        }}
      >
        <div className="fields">
          <label className="field">
            Sandbox port
            <input name="remote" type="number" placeholder="8080" required min={1} max={65535} />
          </label>
          <label className="field">
            Host port
            <input name="host" type="number" placeholder="Same as sandbox" min={1} max={65535} />
          </label>
        </div>
        <div className="actionbar">
          <button className="btn small primary" name="action" value="publish" disabled={busy}>
            Publish
          </button>
          <button className="btn small" name="action" value="unpublish" disabled={busy}>
            Unpublish
          </button>
        </div>
      </form>
      <p role="status">{result}</p>
      {error && (
        <ErrorBanner title="Port command failed">
          <p>{error}</p>
        </ErrorBanner>
      )}
      <div className="desktop-tools">
        <h3>Published ports</h3>
        <button className="textbtn" disabled={busy} onClick={() => void refresh()}>
          Refresh ports
        </button>
      </div>
      {list !== undefined && <pre>{list || "No published ports."}</pre>}
    </section>
  );
}
