// Shopping list panel: plants to buy and a nursery search link.
import type { PlantNames } from './shoppingList';
import { buildShoppingList } from './shoppingList';
import { buildNurseryLinkUrl } from './nurseryLink';
import './ShoppingListPanel.css';

export interface ShoppingListPanelProps {
  placements: ReadonlyArray<{ plantId: string }>;
  /** The `plants` map of the latest Check_Result; empty when none has loaded. */
  plants: PlantNames;
  postcode: string;
}

export function ShoppingListPanel({ placements, plants, postcode }: ShoppingListPanelProps) {
  const rows = buildShoppingList(placements, plants);
  return (
    <section className="shopping-panel" aria-label="Shopping list">
      <h2 className="shopping-panel__heading">Shopping list</h2>
      {rows.length === 0 ? (
        <p className="shopping-panel__muted">No plants are placed yet.</p>
      ) : (
        <ul className="shopping-panel__list">
          {rows.map((row) => (
            <li key={row.plantId} className="shopping-panel__row">
              <span className="shopping-panel__name">{row.commonName}</span>
              {row.botanicalName ? (
                <span className="shopping-panel__botanical"> ({row.botanicalName})</span>
              ) : null}
              <span className="shopping-panel__quantity"> × {row.quantity}</span>
            </li>
          ))}
        </ul>
      )}
      <a
        className="shopping-panel__link"
        href={buildNurseryLinkUrl(postcode)}
        target="_blank"
        rel="noopener noreferrer"
      >
        {`Find nurseries near ${postcode}`}
      </a>
    </section>
  );
}
