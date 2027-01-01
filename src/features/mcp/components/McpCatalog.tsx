import { EmptyState } from "../../../common/components/EmptyState";
import { Button } from "../../../common/components/Button";
import Icon from "../../../common/components/Icon";
import { SearchField } from "../../../common/components/SearchField";
import { catalog, logo, type Setup } from "../catalog";
import { kindLabel } from "../labels";
import "./McpCatalog.css";

export function McpCatalog({
  search,
  onSearch,
  onChoose,
}: {
  search: string;
  onSearch: (value: string) => void;
  onChoose: (setup: Setup) => void;
}) {
  const query = search.trim().toLowerCase();
  const matches = catalog.filter((entry) =>
    `${entry.title} ${entry.id} ${entry.description} ${kindLabel(entry.kind)}`
      .toLowerCase()
      .includes(query),
  );
  return (
    <section className="mcp-catalog" aria-label="MCP catalog">
      <div className="mcp-toolbar">
        <SearchField
          value={search}
          onChange={onSearch}
          label="Search catalog"
          placeholder="Search by name or tool…"
          wide
        />
        <Button variant="primary" onClick={() => onChoose("custom")}>
          <Icon name="plus" size={16} /> Custom server
        </Button>
      </div>
      {matches.length ? (
        <div className="mcp-grid">
          {matches.map((entry) => (
            <button
              type="button"
              key={entry.id}
              className="panel mcp-card"
              onClick={() => onChoose(entry)}
            >
              <img src={logo(entry.id)} width={28} height={28} alt="" />
              <span>
                <strong>{entry.title}</strong>
                <small>{entry.description}</small>
              </span>
              <Icon name="chevron-right" size={15} />
            </button>
          ))}
        </div>
      ) : (
        <EmptyState role="status">
          <h3>No matching servers</h3>
          <p>Try a different search or choose Custom server to enter your own settings.</p>
          <Button onClick={() => onSearch("")}>
            Clear search
          </Button>
        </EmptyState>
      )}
    </section>
  );
}
