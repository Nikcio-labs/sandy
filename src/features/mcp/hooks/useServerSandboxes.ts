import { useCallback, useEffect, useRef, useState } from "react";
import type { ServerSandboxes } from "../../../domain/mcp";
import { listMcpServerSandboxes } from "../../../domain/mcp";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";

type Snapshot = { name: string; value: ServerSandboxes };

/**
 * Reads which local sandboxes have one host registration attached. Attachment
 * state comes from each sandbox's gateway summary, so the read shells out per
 * sandbox and is kept only while the pane is open.
 */
export function useServerSandboxes(name: string) {
  const [stored, setStored] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    const requestId = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const value = await withActionTimeout(
        ACTION_TIMEOUT_MS,
        "Checking MCP server attachments did not finish. Try again.",
        () => listMcpServerSandboxes(name),
      );
      if (!mounted.current || requestId !== request.current) return;
      setStored({ name, value });
    } catch (failure) {
      if (!mounted.current || requestId !== request.current) return;
      setError(actionErrorMessage(failure));
    } finally {
      if (mounted.current && requestId === request.current) setLoading(false);
    }
  }, [name]);

  useEffect(() => {
    request.current += 1;
    setStored(null);
    setError(null);
    setLoading(true);
    void refresh();
    return () => {
      request.current += 1;
    };
  }, [refresh]);

  const value = stored?.name === name ? stored.value : null;
  return { value, loading, error, refresh };
}
