import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ShieldCheck, Info, Search, Printer, AlertTriangle, Check, ArrowUpRight } from "lucide-react";
import { Shell, AllergenTags, PageError } from "@/components/subsafe-shell";
import { Button } from "@/components/ui/button";
import { AllergenChart } from "@/components/allergen-chart";
import { useGuestMenuLive } from "@/components/guest-menu-live";
import { guestReminder, selectedAllergenState } from "@/lib/guest-allergens";
import { menuQuery, pageHead, allergens } from "@/lib/subsafe";
import food from "@/assets/subsafe-food.png.asset.json";
export const Route = createFileRoute("/menu")({
  validateSearch: (s: Record<string, unknown>): { q?: string; allergen?: string } => ({
    ...(typeof s["q"] === "string" && s["q"] ? { q: s["q"] } : {}),
    ...(typeof s["allergen"] === "string" && allergens.some(a => a === s["allergen"])
      ? { allergen: s["allergen"] } : {}),
  }),
  head: () => ({
    ...pageHead("Mesa Street Kitchen menu", "Current dish allergen records, ingredient substitution updates, and a printable allergen chart for the fictional Mesa Street Kitchen."),
    meta: [...pageHead("Mesa Street Kitchen menu", "Current dish allergen records, ingredient substitution updates, and a printable allergen chart for the fictional Mesa Street Kitchen.").meta,
      { property: "og:image", content: food.url }, { name: "twitter:image", content: food.url }],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(menuQuery),
  component: Menu,
  errorComponent: PageError,
  notFoundComponent: PageError,
});
function Menu() {
  const { data, refetch, isRefetchError } = useSuspenseQuery(menuQuery);
  const live = useGuestMenuLive();
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState(false);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const items = data.filter(m => m.name.toLowerCase().includes((search.q ?? "").toLowerCase()));
  const timestamp = data[0]?.last_updated;
  const updated = timestamp ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" }).format(new Date(timestamp)) + " UTC" : "Unavailable";
  async function printChart() {
    setPrinting(true); setPrintError(false);
    try {
      const result = await refetch();
      if (result.error) { setPrintError(true); return; }
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      window.print();
    } catch { setPrintError(true); }
    finally { setPrinting(false); }
  }
  return (
    <Shell current="menu">
      <div className="guest-menu-screen">
        <section className="menu-cover">
          <img src={food.url} alt="Teriyaki chicken bowl with rice and broccoli" />
          <div className="menu-cover-content">
            <div className="eyebrow">FRESH FOOD. CLEAR INFORMATION.</div>
            <h1>Mesa Street<br />Kitchen<span className="brand-dot">.</span></h1>
            <p>Good food, with the details that matter.</p>
            <span className="menu-cover-badge"><ShieldCheck size={16} /> Current recipe allergen information</span>
          </div>
        </section>
        <div className="guest-notice"><Info /><p><strong>A note on allergens.</strong> {guestReminder}</p></div>
        <div className="menu-toolbar">
          <div><div className="eyebrow">FROM OUR KITCHEN</div><h2>The menu <span className="count-label">{items.length} dishes</span></h2></div>
          <div className="menu-filters">
            <label className="search-input"><Search size={17} /><input aria-label="Search dishes" placeholder="Find a dish…" value={search.q ?? ""} onChange={e => navigate({ search: prev => ({ ...(prev.allergen ? { allergen: prev.allergen } : {}), ...(e.target.value ? { q: e.target.value } : {}) }), replace: true })} /></label>
            <Button variant="outline" disabled={printing} onClick={printChart}><Printer />{printing ? "Preparing chart…" : "Print allergen chart"}</Button>
          </div>
        </div>
        <div className="guest-allergen-buttons" role="group" aria-label="Select an allergen">
          {allergens.map(a => <Button variant={search.allergen === a ? "default" : "outline"} aria-pressed={search.allergen === a} key={a} onClick={() => navigate({ search: prev => ({ ...(prev.q ? { q: prev.q } : {}), ...(prev.allergen === a ? {} : { allergen: a }) }), replace: true })}>{search.allergen === a && <Check />}{a}</Button>)}
        </div>
        <div className="menu-record-status"><span>{live ? "Live updates connected" : "Checking for updates every 2 seconds"}</span><span>Last updated: {updated}</span></div>
        {(isRefetchError || printError) && <p role="alert" className="guest-update-error">Current records could not be refreshed. Displayed information may be outdated. {printError && "The chart was not printed."} Check your connection and speak with staff.</p>}
        <div className="menu-grid" aria-live="polite" aria-atomic="false">
          {items.map(m => {
            const state = search.allergen ? selectedAllergenState(m, search.allergen) : null;
            return <article key={m.id} className={`menu-item${state?.contains ? " contains-selected" : ""}`}>
              <div className="menu-item-top"><span className="eyebrow">{m.category}</span><span className="menu-price">${Number(m.price).toFixed(2)}</span></div>
              <h3>{m.name}</h3><p>{m.description}</p>
              {state && <div className={state.contains ? "selected-allergen-result contains" : "selected-allergen-result"}>{state.contains ? <><AlertTriangle size={15} />Contains {search.allergen}.</> : "Not listed in current records."}</div>}
              {state?.updated && <div className="guest-substitution-update">Updated: ingredient substitution.</div>}
              <div className="menu-item-bottom"><AllergenTags values={m.current_allergens} /></div>
              {m.may_contain_allergens.length > 0 && <p className="guest-may-contain"><strong>May contain (separate warning):</strong> {m.may_contain_allergens.join(", ")}</p>}
            </article>;
          })}
        </div>
        {!items.length && <div className="empty-results"><h3>No matching dishes</h3><Button variant="outline" onClick={() => navigate({ search: {} })}>Clear filters<ArrowUpRight /></Button></div>}
        <div className="guest-prototype-note"><p>“May contain” warnings are separate from confirmed ingredients. Warnings may be incomplete; a missing warning does not establish that cross contact is absent.</p><p>Fictional restaurant prototype. The restaurant must verify its information and applicable requirements.</p></div>
      </div>
      <AllergenChart items={data} updated={updated} />
    </Shell>
  );
}
