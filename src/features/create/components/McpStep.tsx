import type { McpServer } from "../../../domain/mcp";
import Icon from "../../../common/components/Icon";
import { TemplateMcp } from "./TemplateMcp";

export function McpStep({
  servers,
  error,
  loading,
  selected,
  onToggle,
  onRefresh,
  onBack,
  onContinue,
}: {
  servers: McpServer[] | null;
  error: string | null;
  loading: boolean;
  selected: string[];
  onToggle: (name: string, checked: boolean) => void;
  onRefresh: () => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  return (
    <div className="panel catalog-panel mcp-step">
      <TemplateMcp
        servers={servers}
        error={error}
        loading={loading}
        selected={selected}
        onToggle={onToggle}
        onRefresh={onRefresh}
      />
      <div className="actionbar">
        <button type="button" className="btn wizard-back" onClick={onBack}>
          Back
        </button>
        <button type="button" className="btn primary" onClick={onContinue}>
          Review template <Icon name="arrow" size={16} />
        </button>
      </div>
    </div>
  );
}
