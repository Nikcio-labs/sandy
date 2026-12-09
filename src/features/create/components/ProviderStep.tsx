import { useEffect, useId, useRef, useState } from "react";
import type { Provider } from "../../../lib/catalog";
import Icon from "../../../common/components/Icon";
import { DiscoveryStep } from "./DiscoveryStep";

export interface ProviderStepProps {
  providers: Provider[];
  disabled: boolean;
  onChange: (providers: Provider[]) => void;
  /** Leaves the wizard for Settings; the wizard's progress is discarded. */
  onEditProviders?: () => void;
  onDiscover: () => void;
  onDiscoverRefresh: () => void;
}

/**
 * The wizard's provider step: a minimal toggle list of the configured
 * providers, initialized from the saved enabled state. Editing providers
 * themselves (names, repositories, versions) stays in Settings, reached
 * through a confirmation because leaving the wizard discards its progress.
 */
export function ProviderStep({
  providers,
  disabled,
  onChange,
  onEditProviders,
  onDiscover,
  onDiscoverRefresh,
}: ProviderStepProps) {
  const [confirming, setConfirming] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);

  const toggle = (provider: Provider, enabled: boolean) =>
    onChange(providers.map((item) => (item.id === provider.id ? { ...item, enabled } : item)));

  return (
    <div className="panel catalog-panel">
      <div className="sectionhead">
        <div>
          <h2>Start with your kit sources</h2>
          <p className="help intro">
            Choose which configured providers discovery reads kits from. Providers and their
            versions are managed in Settings.
          </p>
        </div>
        {/* Without a handler there is nowhere to edit providers, so the
            affordance would only open a confirmation that does nothing. */}
        {onEditProviders && (
          <button
            type="button"
            className="iconbtn"
            aria-label="Edit providers in Settings"
            title="Edit providers in Settings"
            disabled={disabled}
            ref={editRef}
            onClick={() => setConfirming(true)}
          >
            <Icon name="edit" size={16} />
          </button>
        )}
      </div>
      <div className="providerlist" role="group" aria-label="Kit providers">
        {providers.map((provider) => (
          <div className="providerrow" key={provider.id}>
            <label className="check">
              <input
                type="checkbox"
                checked={provider.enabled}
                disabled={disabled}
                onChange={(event) => toggle(provider, event.target.checked)}
              />
              <span className="providerrow-name">
                {provider.label || provider.repository || "Provider"}
              </span>
            </label>
            <span className="badge pill">{provider.reference.trim() || "Latest release"}</span>
          </div>
        ))}
      </div>
      {!providers.length && (
        <p className="note">No providers configured yet. Add them in Settings.</p>
      )}
      <DiscoveryStep
        providers={providers}
        busy={disabled}
        onDiscover={onDiscover}
        onDiscoverRefresh={onDiscoverRefresh}
      />
      {confirming && (
        <LeaveWizardDialog
          onCancel={() => {
            setConfirming(false);
            editRef.current?.focus();
          }}
          onConfirm={() => onEditProviders?.()}
        />
      )}
    </div>
  );
}

/** Confirms leaving the wizard for Settings; closing keeps the wizard open. */
function LeaveWizardDialog({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!dialog.current?.open) {
      dialog.current?.showModal();
      dialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
    }
  }, []);

  return (
    <dialog
      ref={dialog}
      className="appdialog"
      aria-labelledby={`${id}-leave-title`}
      aria-describedby={`${id}-leave-description`}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onClose={onCancel}
    >
      <div className="sectionhead">
        <h2 id={`${id}-leave-title`}>Edit providers in Settings?</h2>
        <button
          type="button"
          className="iconbtn"
          aria-label="Close edit providers dialog"
          onClick={onCancel}
        >
          <Icon name="close" size={20} />
        </button>
      </div>
      <p className="help intro" id={`${id}-leave-description`}>
        You’re about to leave the wizard to edit providers in Settings. Kit choices made in this
        session are not saved.
      </p>
      <div className="actionbar end">
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn primary" onClick={onConfirm}>
          <Icon name="settings" size={16} /> Edit providers
        </button>
      </div>
    </dialog>
  );
}
