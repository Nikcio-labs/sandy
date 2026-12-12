import { useEffect, useRef, useState } from "react";
import Icon from "../../../common/components/Icon";
import { dismissClipboardTip, getPreferences } from "../../../domain/preferences";
import "./ClipboardPasteTip.css";

interface Props {
  /** Setup has enough CLI state confirmed to trust the setting's verdict. */
  setupReady: boolean;
  /** `false` only when the CLI last confirmed that image pasting is off. */
  imagePasteOn: boolean | null;
  onOpenSettings: () => void;
  /** Called after the tip disappears so keyboard focus can move somewhere stable. */
  onDismissed?: () => void;
}

/**
 * The one-time tip for turning on clipboard image pasting. A dismissal is
 * persisted in Sandy's preferences so it is not shown again. A missing or
 * corrupt preferences file counts as "not yet dismissed", so the tip can
 * appear again on later launches until it is dismissed and rewrites the
 * file; only a failure of the preferences command itself keeps it hidden
 * for this session.
 */
export default function ClipboardPasteTip({
  setupReady,
  imagePasteOn,
  onOpenSettings,
  onDismissed,
}: Props) {
  const [visible, setVisible] = useState(false);
  // A failed write must not bring the tip back when the status refreshes
  // during this session.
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
    // The tip is informational; a write failure only means it may appear on
    // a later launch and must not interrupt the user here.
    void dismissClipboardTip().catch(() => {});
    onDismissed?.();
  };

  if (!visible) return null;

  return (
    <aside
      className="clipboard-tip"
      role="status"
      aria-label="Clipboard image pasting tip"
    >
      <span className="clipboard-tip-icon">
        <Icon name="clipboard" size={17} />
      </span>
      <div className="clipboard-tip-copy">
        <strong>Paste screenshots into agent chats</strong>
        <p>
          Turn on image pasting under <b>Settings → Sandbox settings</b> to paste straight from
          your clipboard.
        </p>
        <button
          type="button"
          className="btn small"
          onClick={() => {
            close();
            onOpenSettings();
          }}
        >
          Open Settings
        </button>
      </div>
      <button
        type="button"
        className="iconbtn clipboard-tip-close"
        aria-label="Dismiss clipboard tip"
        onClick={close}
      >
        <Icon name="close" size={14} />
      </button>
    </aside>
  );
}
