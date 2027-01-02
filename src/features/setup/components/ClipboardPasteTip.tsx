import { useEffect, useRef, useState } from "react";
import { Button } from "../../../common/components/Button";
import Icon from "../../../common/components/Icon";
import { dismissClipboardTip, getPreferences } from "../../../domain/preferences";

interface Props {
  setupReady: boolean;
  imagePasteOn: boolean | null;
  onOpenSettings: () => void;
  onDismissed?: () => void;
}

/** The one-time tip for turning on clipboard image pasting. */
export default function ClipboardPasteTip({
  setupReady,
  imagePasteOn,
  onOpenSettings,
  onDismissed,
}: Props) {
  const [visible, setVisible] = useState(false);
  const dismissed = useRef(false);

  useEffect(() => {
    if (dismissed.current || !setupReady || imagePasteOn !== false) {
      setVisible(false);
      return;
    }
    let active = true;
    void getPreferences()
      .then((preferences) => {
        if (active) setVisible(!preferences.clipboardTipDismissed);
      })
      .catch(() => {
        if (active) setVisible(false);
      });
    return () => {
      active = false;
    };
  }, [setupReady, imagePasteOn]);

  const close = () => {
    dismissed.current = true;
    setVisible(false);
    void dismissClipboardTip().catch(() => {});
    onDismissed?.();
  };

  if (!visible) return null;

  return (
    <aside
      className="clipboard-tip fixed bottom-[18px] left-[calc(var(--rail-width,0px)+18px)] right-[18px] z-20 grid max-w-[340px] grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2.5 rounded-card border border-line-strong bg-surface py-[13px] pl-[14px] pr-2.5 text-body-sm shadow-floating transition-[opacity,translate,transform] duration-panel ease-out starting:translate-y-2 starting:opacity-0"
      role="status"
      aria-label="Clipboard image pasting tip"
    >
      <span className="clipboard-tip-icon grid size-8 place-items-center rounded-lg bg-brand-soft text-brand-dark">
        <Icon name="clipboard" size={17} />
      </span>
      <div className="clipboard-tip-copy min-w-0 pt-[1px]">
        <strong className="mb-1 block font-semibold leading-[1.4] text-ink">
          Paste screenshots into agent chats
        </strong>
        <p className="mb-2 mt-0 text-meta leading-[1.55] text-muted">
          Turn on image pasting under <b className="font-semibold text-ink">Settings → Sandbox settings</b>{" "}
          to paste straight from your clipboard.
        </p>
        <Button
          size="small"
          onClick={() => {
            close();
            onOpenSettings();
          }}
        >
          Open Settings
        </Button>
      </div>
      <Button
        variant="icon"
        className="clipboard-tip-close -mr-0.5 -mt-0.5"
        aria-label="Dismiss clipboard tip"
        onClick={close}
      >
        <Icon name="close" size={14} />
      </Button>
    </aside>
  );
}
