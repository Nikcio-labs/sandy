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
    const timer = setTimeout(onDismiss, 140);
    return () => clearTimeout(timer);
  }, [leaving, onDismiss]);

  return (
    <div
      data-slot="toast"
      data-kind={notice.kind}
      className={cn(
        "toast pointer-events-auto flex w-fit min-w-0 max-w-full items-center gap-2.5 rounded-lg border border-line-strong bg-surface py-2 pl-3 pr-2 text-body-sm shadow-floating transition-[opacity,translate,transform] duration-toast ease-hover starting:translate-y-2 starting:opacity-0",
        notice.kind === "error" && "error",
        leaving && "leaving translate-y-2 opacity-0 duration-[140ms]",
      )}
      role={notice.kind === "error" ? "alert" : "status"}
    >
      <Icon
        name={notice.kind === "success" ? "check" : "info"}
        size={16}
        className={cn("w-4 shrink-0", notice.kind === "error" ? "text-red" : "text-green")}
      />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{notice.text}</span>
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
        "toasts pointer-events-none fixed bottom-4 right-4 z-40 flex max-w-[min(380px,calc(100%-36px))] flex-col items-end gap-2",
        className,
      )}
      aria-live="polite"
      aria-atomic="true"
    >
      {notice && <Toast key={`${notice.kind}:${notice.text}`} notice={notice} onDismiss={onDismiss} />}
    </div>
  );
}
