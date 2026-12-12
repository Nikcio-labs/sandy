import type { ConnectionInfo } from "../../../domain/sandbox";
import type { Method } from "./ConnectionMethods";
import { displayText } from "../../../common/lib/displayText";

export function EditorSteps({
  method,
  info,
  sandboxName,
}: {
  method: Exclude<Method, "terminal">;
  info: ConnectionInfo | null;
  sandboxName: string;
}) {
  if (method === "opencode") {
    return (
      <ol className="connection-steps">
        <li>
          Open <strong>OpenCode Desktop</strong> on your computer.
        </li>
        <li>
          Go to <strong>Settings → Server → Add SSH Server</strong>.
        </li>
        <li>
          Enter <code>{displayText(info?.host ?? `${sandboxName}.sbx`)}</code>.
        </li>
        <li>Save the server and select it to connect to the sandbox.</li>
      </ol>
    );
  }
  return (
    <ol className="connection-steps">
      <li>
        Install the <strong>Remote – SSH</strong> extension in VS Code.
      </li>
      <li>
        Click the <strong>&gt;&lt; remote connection button</strong> in the bottom-left corner.
      </li>
      <li>
        Choose <strong>Connect to Host…</strong> and enter{" "}
        <code>{displayText(info?.host ?? `${sandboxName}.sbx`)}</code>.
      </li>
      <li>
        Connect, then use <strong>Open Folder</strong> to choose your project inside the sandbox.
      </li>
    </ol>
  );
}
