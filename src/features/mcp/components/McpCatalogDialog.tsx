import { useEffect, useId, useRef, useState } from "react";
import Icon from "../../../common/components/Icon";
import { useDialogBackdropClose } from "../../../common/hooks/useDialogBackdropClose";
import type { McpServer } from "../../../domain/mcp";
import type { Setup } from "../catalog";
import { AddMcpServerDialog } from "./AddMcpServerDialog";
import { McpCatalog } from "./McpCatalog";

export function McpCatalogDialog({
  servers,
  onAdded,
  onClose,
}: {
  servers: McpServer[];
  onAdded: (name: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [search, setSearch] = useState("");
  const backdrop = useDialogBackdropClose(() => dialog.current?.close());

  useEffect(() => {
    if (!setup) {
      dialog.current?.showModal();
      dialog.current?.querySelector("input")?.focus();
    }
  }, [setup]);

  if (setup) {
    return (
      <AddMcpServerDialog
        setup={setup}
        servers={servers}
        onBack={() => setSetup(null)}
        onAdded={onAdded}
        onClose={onClose}
      />
    );
  }
  return (
    <dialog
      ref={dialog}
      className="appdialog mcp-browse"
      aria-labelledby={id}
      onClose={onClose}
      {...backdrop}
    >
      <div className="sectionhead">
        <h2 id={id}>MCP catalog</h2>
        <button
          type="button"
          className="iconbtn"
          aria-label="Close catalog"
          onClick={() => dialog.current?.close()}
        >
          <Icon name="close" size={18} />
        </button>
      </div>
      <p className="help intro">Add a server to this computer and select it for your template.</p>
      <McpCatalog search={search} onSearch={setSearch} onChoose={setSetup} />
    </dialog>
  );
}
