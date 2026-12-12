import type { SavedTemplate } from "../../../domain/templates";
import { Pane } from "../../../common/components/Pane";
import Icon from "../../../common/components/Icon";
import { displayText } from "../../../common/lib/displayText";
import "./TemplateInspector.css";

/**
 * The template detail pane body, rendered inside the shared Pane chrome:
 * badges, workspace and file details, and the saved YAML preview. The
 * header actions (Launch/Edit/Delete) are passed to Pane so they sit
 * beside the template name.
 */
export function TemplateInspector({
  template,
  onBack,
  onEdit,
  onDelete,
  onLaunch,
  onCopyYaml,
}: {
  template: SavedTemplate;
  onBack: () => void;
  onEdit?: (templateId: string) => void;
  /** The triggering button is passed back so focus can return to it after the dialog closes. */
  onDelete: (template: SavedTemplate, trigger: HTMLButtonElement) => void;
  onLaunch: (template: SavedTemplate) => void;
  onCopyYaml: () => void;
}) {
  return (
    <Pane
      label={displayText(template.name)}
      onBack={onBack}
      actions={
        <>
          <button type="button" className="btn primary" onClick={() => onLaunch(template)}>
            <Icon name="create" size={16} /> Launch
          </button>
          {onEdit && (
            <button type="button" className="btn" onClick={() => onEdit(template.id)}>
              <Icon name="edit" size={14} /> Edit
            </button>
          )}
          <button
            type="button"
            className="btn danger"
            onClick={(event) => onDelete(template, event.currentTarget)}
          >
            <Icon name="trash" size={14} /> Delete
          </button>
        </>
      }
    >
      <div className="templatepanebody">
        <div className="actions">
          <span className="badge">{displayText(template.agent)}</span>
          <span className="badge violet">Kit v{template.kitVersion}</span>
        </div>
        <dl className="details">
          <dt>Workspace</dt>
          <dd>{template.workspace ? displayText(template.workspace) : "None (mountless)"}</dd>
          <dt>Template file</dt>
          <dd>
            <code>{displayText(template.path)}</code>
          </dd>
        </dl>
        <pre
          className="templatepane-yaml"
          aria-label={`Saved YAML for ${displayText(template.name)}`}
        >
          <code>{displayText(template.content)}</code>
        </pre>
        <button type="button" className="textbtn" onClick={onCopyYaml}>
          <Icon name="clipboard" size={13} /> Copy YAML
        </button>
      </div>
    </Pane>
  );
}
