import { EmptyState } from "../../../common/components/EmptyState";
import { Button } from "../../../common/components/Button";
import Icon from "../../../common/components/Icon";
import { SearchField } from "../../../common/components/SearchField";
import { catalog, logo, type Setup } from "../catalog";
import { kindLabel } from "../labels";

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
      <div className="mb-md flex items-center gap-3">
        <SearchField
          className="m-0 min-h-[40px] min-w-0 flex-1 bg-surface"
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
        <div className="mcp-grid grid grid-cols-[repeat(auto-fill,minmax(min(100%,248px),1fr))] gap-3">
          {matches.map((entry) => (
            <button
              type="button"
              key={entry.id}
              className="panel mcp-card flex items-center gap-3 overflow-hidden rounded-lg border border-line bg-surface py-[18px] pl-[18px] pr-[14px] text-left text-ink shadow-panel transition-[border-color,background-color] duration-hover ease-hover hover:border-brand-border hover:bg-brand-faint"
              onClick={() => onChoose(entry)}
            >
              <img
                src={logo(entry.id)}
                width={28}
                height={28}
                alt=""
                className="shrink-0 object-contain"
              />
              <span>
                <strong className="text-body font-[630]">{entry.title}</strong>
                <small className="mt-1 block text-meta text-muted">{entry.description}</small>
              </span>
              <Icon name="chevron-right" size={15} className="ml-auto text-faint" />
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
