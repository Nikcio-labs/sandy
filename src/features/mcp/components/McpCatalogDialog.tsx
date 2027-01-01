import { useId, useState } from "react";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../../common/components/Dialog";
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
  const [setup, setSetup] = useState<Setup | null>(null);
  const [search, setSearch] = useState("");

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
    <Dialog
      className="w-[min(980px,calc(100vw-48px))] [&_.mcp-grid]:max-h-[min(68dvh,620px)] [&_.mcp-grid]:overflow-auto [&_.mcp-grid]:pb-1 [&_.mcp-grid]:pl-[1px] [&_.mcp-grid]:pr-[5px] [&_.mcp-grid]:pt-[1px]"
      initialFocus="input"
      aria-labelledby={id}
      onClose={onClose}
    >
      <DialogHeader>
        <DialogTitle id={id}>MCP catalog</DialogTitle>
        <DialogClose label="Close catalog" iconSize={18} />
      </DialogHeader>
      <DialogDescription>
        Add a server to this computer and select it for your template.
      </DialogDescription>
      <McpCatalog search={search} onSearch={setSearch} onChoose={setSetup} />
    </Dialog>
  );
}
