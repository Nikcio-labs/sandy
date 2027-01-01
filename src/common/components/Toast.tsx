import { useEffect, useState } from "react";
import { cn } from "../lib/cn";
import { Button } from "./Button";
import Icon from "./Icon";

export type ToastNotice = { kind: "success" | "error"; text: string };

export function Toast({ notice, onDismiss }: { notice: ToastNotice; onDismiss: () => void }) {
  const [leaving, setLeaving] = useState(false);

  const dismiss = () => setLeaving(true);

  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(onDismiss, 120);
    return () => clearTimeout(timer);
  }, [leaving, onDismiss]);

  return (
    <div
      data-slot="toast"
      data-kind={notice.kind}
      className={cn(
        "toast pointer-events-auto flex min-w-0 max-w-full items-center gap-2.5 rounded-lg border border-line-strong bg-surface px-3 py-[11px] text-body-sm shadow-floating transition-[opacity,transform] duration-[180ms] ease-out starting:translate-y-[7px] starting:opacity-0 [&_>span]:min-w-0 [&_>span]:[overflow-wrap:anywhere] [&_>svg]:w-4 [&_>svg]:shrink-0",
        notice.kind === "error" ? "error [&_>svg]:text-red" : "[&_>svg]:text-green",
        leaving && "leaving translate-y-[7px] opacity-0 duration-[120ms]",
      )}
      role={notice.kind === "error" ? "alert" : "status"}
    >
      <Icon name={notice.kind === "success" ? "check" : "info"} size={16} />
      <span>{notice.text}</span>
      <Button variant="icon" aria-label="Dismiss notification" onClick={dismiss}>
        <Icon name="close" size={14} />
      </Button>
    </div>
  );
}

/** The fixed bottom-right region every page renders its notice into. */
export function ToastHost({
  notice,
  onDismiss,
  className,
}: {
  notice: ToastNotice | null;
  onDismiss: () => void;
  className?: string;
}) {
  return (
    <div
      data-slot="toast-host"
      className={cn(
        "toasts pointer-events-none fixed bottom-[18px] right-[18px] z-40 flex max-w-[min(380px,calc(100%-36px))] flex-col items-end gap-2",
        className,
      )}
      aria-live="polite"
      aria-atomic="true"
    >
      {notice && <Toast notice={notice} onDismiss={onDismiss} />}
    </div>
  );
}
