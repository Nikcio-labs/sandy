import type { KitOption } from "../kit";
import Icon from "../../../common/components/Icon";
import { Dunes } from "../../../common/components/Dunes";

/**
 * The wizard's running summary: the environment being assembled, updated
 * as the steps progress.
 */
export function RecipeAside({ agent, mixins }: { agent: KitOption | null; mixins: KitOption[] }) {
  return (
    <aside className="recipe" aria-label="Environment summary">
      {agent && (
        <p>
          <strong>{agent.name}</strong>
        </p>
      )}
      {mixins.map((kit) => (
        <p key={kit.id}>
          <Icon name="plus" size={12} /> {kit.name}
        </p>
      ))}
      <Dunes awake={!!agent} />
    </aside>
  );
}
