import { allergens, type MenuItem } from "@/lib/subsafe";
import { chartCells, guestReminder } from "@/lib/guest-allergens";

export function AllergenChart({ name, items, updated, isDemo }: { name: string; items: MenuItem[]; updated: string; isDemo: boolean }) {
  return <section className="print-allergen-chart" aria-label="Allergen chart">
    <h1>{name}</h1>
    <h2>Current allergen chart · SubSafe</h2>
    <p>Last updated: {updated}</p>
    <p>{guestReminder}</p>
    <p>● = Contains, per current records. — = Not listed in current records, which is not proof of absence.</p>
    <table>
      <caption>Contained allergens · all menu items</caption>
      <thead><tr><th scope="col">Dish</th>{allergens.map(a => <th scope="col" key={a}>{a}</th>)}</tr></thead>
      <tbody>{items.map(m => <tr key={m.id}><th scope="row">{m.name}</th>{chartCells(m, allergens).map((contains, i) => <td key={allergens[i]}>{contains ? "●" : "—"}</td>)}</tr>)}</tbody>
    </table>
    <h3>Separate “may contain” warnings</h3>
    {items.some(m => m.may_contain_allergens.length) ? items.filter(m => m.may_contain_allergens.length).map(m => <p key={m.id}><strong>{m.name}:</strong> {m.may_contain_allergens.join(", ")}</p>) : <p>None recorded.</p>}
    <p>Warnings may be incomplete. A missing warning does not mean cross contact is absent.</p>
    {isDemo && <p>Fictional demo restaurant.</p>}
  </section>;
}
