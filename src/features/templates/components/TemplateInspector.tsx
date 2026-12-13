import type { SavedTemplate } from "../../../domain/templates";
import { Pane } from "../../../common/components/Pane";
import Icon from "../../../common/components/Icon";
import "./TemplateInspector.css";

export function TemplateInspector({
  active = true,
  template,
  onBack,
  onEdit,
  onDelete,
  onLaunch,
  onCopyYaml,
}: {
  active?: boolean;
  template: SavedTemplate;
  onBack: () => void;
  onEdit?: (templateId: string) => void;
  /** The triggering button is passed back so focus can return to it after the dialog closes. */
  onDelete: (template: SavedTemplate, trigger: HTMLButtonElement) => void;
  onLaunch: (template: SavedTemplate) => void;
  onCopyYaml: () => void;
}) {
  const isLocalFile = template.source === "local_file";
  return (
    <Pane
      active={active}
      label={template.name}
      backLabel="Templates"
      onBack={onBack}
      actions={
        <>
          {onEdit && !isLocalFile && (
            <button type="button" className="btn" onClick={() => onEdit(template.id)}>
              <Icon name="edit" size={16} /> Edit
            </button>
          )}
          <button type="button" className="btn primary" onClick={() => onLaunch(template)}>
            <Icon name="play" size={16} /> Launch
          </button>
        </>
      }
    >
      <div className="templatepanebody">
        <div className="actions">
          <span className="badge">{template.agent}</span>
          {isLocalFile ? (
            <span className="badge accent">Local file</span>
          ) : (
            template.kitVersion !== null && (
              <span className="badge accent">Kit v{template.kitVersion}</span>
            )
          )}
        </div>
        <dl className="details">
          <dt>Workspace</dt>
          <dd>
            {template.workspace ? (
              <>
                {template.workspace}
                {template.workspaceClone && <span className="badge">Clone mode</span>}
              </>
            ) : template.additionalWorkspaces.length ? (
              "None"
            ) : (
              "None (mountless)"
            )}
          </dd>
          {template.additionalWorkspaces.length > 0 && (
            <>
              <dt>Additional workspaces</dt>
              <dd>
                <ul className="template-extra-workspaces">
                  {template.additionalWorkspaces.map((mount, index) => (
                    <li key={`${mount.path}-${index}`}>
                      <code>{mount.path}</code>
                      {mount.target && (
                        <span>
                          {" → "}
                          <code>{mount.target}</code>
                        </span>
                      )}
                      {mount.readOnly && <span className="badge">Read-only</span>}
                    </li>
                  ))}
                </ul>
              </dd>
            </>
          )}
          <dt>MCP servers</dt>
          <dd>{template.mcpServers?.length ? template.mcpServers.join(", ") : "None"}</dd>
          <dt>Template file</dt>
          <dd>
            <code>{template.path}</code>
          </dd>
        </dl>
        <details className="template-source">
          <summary>Show saved YAML</summary>
          <button type="button" className="textbtn" onClick={onCopyYaml}>
            <Icon name="clipboard" size={13} /> Copy YAML
          </button>
          <pre className="templatepane-yaml" aria-label={`Saved YAML for ${template.name}`}>
            <code>{template.content}</code>
          </pre>
        </details>
        <button
          type="button"
          className="btn small danger"
          onClick={(event) => onDelete(template, event.currentTarget)}
        >
          <Icon name="trash" size={14} /> {isLocalFile ? "Remove" : "Delete"}
        </button>
      </div>
    </Pane>
  );
}
