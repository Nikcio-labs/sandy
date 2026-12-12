import type { KitOption } from "../kit";
import Icon from "../../../common/components/Icon";

/**
 * The wizard's running summary: the environment being assembled, updated
 * as the steps progress.
 */
export function RecipeAside({
  agent,
  mixins,
  workspace,
  mountless,
}: {
  agent: KitOption | null;
  mixins: KitOption[];
  workspace: string;
  mountless: boolean;
}) {
  return (
    <aside className="recipe" aria-label="Environment summary">
      <div className="recipemark">
        <Icon name="box" />
      </div>
      <h3>Your environment</h3>
      <p>
        <strong>{agent ? agent.name : "No agent chosen yet"}</strong>
      </p>
      <p>
        {agent
          ? agent.kind === "workload"
            ? "Workload"
            : "Agent"
          : "Pick one in the previous step"}
      </p>
      {mixins.map((kit) => (
        <p key={kit.id}>
          <Icon name="plus" size={12} /> {kit.name}
        </p>
      ))}
      <p>{mountless ? "No project folder" : workspace.trim() || "Project folder not chosen yet"}</p>
      <p>Saved as a reusable template.</p>
    </aside>
  );
}
