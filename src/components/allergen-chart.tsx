import { allergens, type MenuItem } from "@/lib/subsafe";
import { chartCells, guestReminder } from "@/lib/guest-allergens";

export function AllergenChart({ items, updated }: { items: MenuItem[]; updated: string }) {
  return <section className="print-allergen-chart" aria-label="Allergen chart">
    <h1>Mesa Street Kitchen</h1>
    <h2>Current allergen records · SubSafe prototype</h2>
    <p>Last updated: {updated}</p>
    <p>{guestReminder}</p>
    <p>● = Contains in current records. — = Not listed in current records, not proof of absence.</p>
    <table>
      <caption>Confirmed contained allergens · All menu items</caption>
      <thead><tr><th scope="col">Dish</th>{allergens.map(a => <th scope="col" key={a}>{a}</th>)}</tr></thead>
      <tbody>{items.map(m => <tr key={m.id}><th scope="row">{m.name}</th>{chartCells(m, allergens).map((contains, i) => <td key={allergens[i]}>{contains ? "●" : "—"}</td>)}</tr>)}</tbody>
    </table>
    <h3>Separately recorded “may contain” warnings</h3>
    {items.filter(m => m.may_contain_allergens.length).map(m => <p key={m.id}><strong>{m.name}:</strong> {m.may_contain_allergens.join(", ")}</p>)}
    <p>Warnings may be incomplete. Missing warnings do not establish that cross contact is absent.</p>
    <p>Fictional restaurant prototype. The restaurant must verify its information and applicable requirements.</p>
  </section>;
}