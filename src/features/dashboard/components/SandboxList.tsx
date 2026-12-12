import type { SandboxInfo } from "../../../domain/sandbox";
import Icon from "../../../common/components/Icon";
import { Avatar } from "../../../common/components/Avatar";
import { StatePill } from "../../../common/components/StatePill";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { SearchField } from "../../../common/components/SearchField";
import { stateKind } from "../../../common/lib/sandboxState";
import { displayText } from "../../../common/lib/displayText";
import type { PendingAction } from "../sandboxActions";
import "./SandboxList.css";

export function SandboxList({
  sandboxes,
  visible,
  error,
  refreshing,
  installed,
  selected,
  pending,
  search,
  onSearch,
  onRefresh,
  onSelect,
  onOpen,
  onCreate,
}: {
  sandboxes: SandboxInfo[] | null;
  visible: SandboxInfo[];
  error: string | null;
  refreshing: boolean;
  installed: boolean;
  selected: string | null;
  pending: Map<string, PendingAction>;
  search: string;
  onSearch: (value: string) => void;
  onRefresh: () => void;
  /** Passing null deselects and closes the inspector. */
  onSelect: (name: string | null) => void;
  onOpen: (sandbox: SandboxInfo) => void;
  onCreate: () => void;
}) {
  const loading = sandboxes === null;
  return (
    <>
      {/* Refresh failures sit above the panel so the last known rows stay
          visible and recover without replaying the list. */}
      {error && (
        <ErrorBanner
          title="Couldn’t refresh your sandboxes."
          actionLabel="Try again"
          disabled={refreshing}
          onAction={onRefresh}
        >
          <p>{error}</p>
        </ErrorBanner>
      )}
      <section className="panel" aria-label="Local sandboxes" aria-busy={loading || refreshing}>
        <div className="listhead">
          <h2>All sandboxes</h2>
          {sandboxes !== null && <span className="badge">{sandboxes.length}</span>}
          <SearchField
            value={search}
            onChange={onSearch}
            placeholder="Search sandboxes…"
            label="Search sandboxes"
          />
          <button
            className="iconbtn"
            aria-label="Refresh sandboxes"
            title="Refresh sandboxes"
            disabled={refreshing || loading || !installed}
            onClick={onRefresh}
          >
            <Icon name="refresh" size={16} />
          </button>
        </div>
        {loading && !error && installed && (
          <div role="status">
            {Array.from({ length: 3 }, (_, index) => (
              <div className="skeleton" key={index} aria-hidden="true">
                <div className="bone face" />
                <div>
                  <div className="bone line" />
                  <div className="bone line short" />
                </div>
              </div>
            ))}
          </div>
        )}
        {!loading && visible.length === 0 && (
          <div className="empty">
            <span className={`avatar ${search ? "sand" : ""}`}>
              <Icon name={search ? "search" : "dune"} size={22} />
            </span>
            <h3>{search ? "No matching sandboxes" : "Room for your next project"}</h3>
            <p>
              {search
                ? "Try another name, agent, or workspace."
                : "Choose an agent and a project folder, or start without a host folder."}
            </p>
            {search ? (
              <button className="btn" onClick={() => onSearch("")}>
                Clear search
              </button>
            ) : (
              <button className="btn primary" onClick={onCreate}>
                Create sandbox
              </button>
            )}
          </div>
        )}
        <div className="rows">
          {visible.map((sandbox) => {
            const running = stateKind(sandbox.state) === "running";
            const pendingAction = pending.get(sandbox.name);
            const busy = !!pendingAction;
            // Only a start launched from this row spins here; actions started
            // elsewhere keep the label and just disable the button.
            const starting = pendingAction?.action === "start" && pendingAction.source === "list";
            return (
              <div
                key={sandbox.name}
                className={`row ${selected === sandbox.name ? "selected" : ""}`}
                aria-busy={busy}
              >
                <button
                  className="rowselect"
                  aria-pressed={selected === sandbox.name}
                  onClick={() => onSelect(selected === sandbox.name ? null : sandbox.name)}
                >
                  <Avatar name={sandbox.name} />
                  <span className="rowinfo">
                    <span className="rowname">{displayText(sandbox.name)}</span>
                    <span className="rowmeta">
                      {sandbox.agent && <span className="agent">{displayText(sandbox.agent)}</span>}
                      {sandbox.agent && <span aria-hidden="true">·</span>}{" "}
                      {sandbox.workspace ? displayText(sandbox.workspace) : "No host workspace"}
                    </span>
                  </span>
                  <StatePill state={sandbox.state} />
                </button>
                <span className="rowaction">
                  <button
                    className={`btn small ${running ? "primary" : ""}`}
                    disabled={busy || !installed}
                    aria-label={
                      starting
                        ? `Starting ${displayText(sandbox.name)}`
                        : `${running ? "Open" : "Start"} ${displayText(sandbox.name)}`
                    }
                    onClick={() => onOpen(sandbox)}
                  >
                    {starting && <span className="spinner" aria-hidden="true" />}
                    {running ? "Open" : "Start"}
                  </button>
                </span>
              </div>
            );
          })}
        </div>
        {search && sandboxes !== null && (
          <p className="resultcount" role="status" hidden={!search}>
            Showing {visible.length} of {sandboxes.length} sandboxes
          </p>
        )}
      </section>
    </>
  );
}
