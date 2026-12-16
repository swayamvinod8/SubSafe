import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, CircleHelp, Info, Printer, Search, ShieldCheck, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { PageError } from "@/components/subsafe-shell";
import { AllergenChart } from "@/components/allergen-chart";
import { WorkspaceSkeleton } from "@/components/workspace-skeleton";
import { useGuestMenuLive } from "@/components/guest-menu-live";
import { useFeedbackToast } from "@/components/use-feedback-toast";
import { allergens, allergenListParam, parseAllergenList, type Allergen } from "@/lib/allergens";
import { dishStatus, guestReminder, rememberedAllergiesKey, safeCount, sortForGuest } from "@/lib/guest-allergens";
import { guestMenuQuery, pageHead } from "@/lib/subsafe";
import { formatViewerTime } from "@/lib/viewer-time";

type GuestSearch = { allergies?: string; hide?: boolean; q?: string };

export const Route = createFileRoute("/r/$slug")({
  validateSearch: (s: Record<string, unknown>): GuestSearch => {
    const picked = allergenListParam(parseAllergenList(s["allergies"]));
    return {
      ...(picked ? { allergies: picked } : {}),
      ...(s["hide"] === true || s["hide"] === "1" || s["hide"] === "true" ? { hide: true } : {}),
      ...(typeof s["q"] === "string" && s["q"] ? { q: s["q"].slice(0, 80) } : {}),
    };
  },
  loader: async ({ context, params }) => {
    const data = await context.queryClient.ensureQueryData(guestMenuQuery(params.slug));
    return { name: data.restaurant?.name ?? "Menu not found" };
  },
  head: ({ loaderData }) => pageHead(`${loaderData?.name ?? "Menu"} allergen menu`, "Pick your allergies and see which dishes are safe, updated live when the kitchen swaps an ingredient."),
  component: GuestMenu,
  pendingComponent: () => <div className="ss-guest"><WorkspaceSkeleton label="Loading the menu" /></div>,
  errorComponent: PageError,
});

function sameDay(value: string, now: Date) {
  return new Date(value).toDateString() === now.toDateString();
}

function GuestMenu() {
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const hydrated = useHydrated();
  const { data, refetch, isRefetchError } = useSuspenseQuery(guestMenuQuery(slug));
  const live = useGuestMenuLive(data.restaurant?.id, slug);
  const selected = parseAllergenList(search.allergies);
  const [remember, setRemember] = useState(false);
  const [printing, setPrinting] = useState(false);
  const restored = useRef(false);
  useFeedbackToast(isRefetchError ? "The menu could not be refreshed. Check your connection and ask staff." : "");

  // Bring back allergies saved on this phone, unless the link already picks some.
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const saved = parseAllergenList(window.localStorage.getItem(rememberedAllergiesKey));
      if (saved.length) setRemember(true);
      if (saved.length && !search.allergies) void navigate({ search: prev => ({ ...prev, allergies: allergenListParam(saved) }), replace: true });
    } catch { /* storage can be blocked; remembering just stays off */ }
  }, [navigate, search.allergies]);
  useEffect(() => {
    if (!restored.current) return;
    try {
      if (remember && selected.length) window.localStorage.setItem(rememberedAllergiesKey, allergenListParam(selected));
      else window.localStorage.removeItem(rememberedAllergiesKey);
    } catch { /* ignore */ }
  }, [remember, search.allergies]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data.restaurant) return <div className="ss-guest"><div className="ss-guest-empty">
    <h1>Menu not found</h1><p>This QR code doesn’t match a restaurant on SubSafe. Ask staff for the current menu.</p>
    <Button asChild variant="outline"><Link to="/">Go to SubSafe</Link></Button>
  </div></div>;

  const restaurant = data.restaurant;
  const now = new Date();
  const toggle = (a: Allergen) => {
    const next = selected.includes(a) ? selected.filter(x => x !== a) : [...selected, a];
    void navigate({ search: prev => { const { allergies: _old, ...rest } = prev; const value = allergenListParam(next); return value ? { ...rest, allergies: value } : rest; }, replace: true });
  };
  const query = (search.q ?? "").toLowerCase();
  const matching = data.items.filter(d => !query || d.name.toLowerCase().includes(query) || d.description.toLowerCase().includes(query));
  let dishes = sortForGuest(matching, selected);
  if (search.hide && selected.length) dishes = dishes.filter(d => dishStatus(d, selected).status !== "unsafe");
  const changedToday = data.items.filter(d => d.has_substitution && sameDay(d.changed_at, now));
  const changedForYou = changedToday.filter(d => dishStatus(d, selected).changedForYou.length > 0);
  const lastUpdated = data.items.reduce<string | null>((latest, d) => !latest || d.last_updated > latest ? d.last_updated : latest, null);
  const updated = lastUpdated ? hydrated ? formatViewerTime(lastUpdated) : "—" : "Unavailable";
  const safe = safeCount(matching, selected);

  async function printChart() {
    setPrinting(true);
    try {
      const result = await refetch();
      if (!result.error) {
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        window.print();
      }
    } finally { setPrinting(false); }
  }

  return <>
    <div className="ss-guest">
      <header className="ss-guest-header">
        <div className="ss-guest-brand"><ShieldCheck size={16} aria-hidden="true" /> Allergen menu by SubSafe{restaurant.is_demo && <Link to="/demo" className="ss-demo-pill">Demo</Link>}</div>
        <h1>{restaurant.name}</h1>
        <div className="ss-guest-meta">
          {restaurant.city && <span>{restaurant.city}</span>}
          <span className={live ? "ss-live on" : "ss-live"}><span className="ss-live-dot" />{live ? "Live" : "Checking for updates"}</span>
          <span>Updated {updated}</span>
        </div>
      </header>

      {changedToday.length > 0 && <div className={changedForYou.length ? "ss-change-banner danger" : "ss-change-banner"} role="status">
        <AlertTriangle size={18} aria-hidden="true" />
        <div><strong>{changedForYou.length ? `Changed today for your allergies: ${changedForYou.map(d => d.name).join(", ")}` : `Updated today: ${changedToday.length} ${changedToday.length === 1 ? "dish" : "dishes"} changed because of a supplier swap`}</strong>
          <span>The kitchen got a different brand of an ingredient. These cards show the new allergens.</span></div>
      </div>}

      <section className="ss-allergy-picker" aria-labelledby="your-allergies">
        <h2 id="your-allergies">Your allergies</h2>
        <p>Tap all that apply. We’ll check every dish.</p>
        <div className="ss-chips" role="group" aria-label="Your allergies">
          {allergens.map(a => {
            const on = selected.includes(a);
            return <button type="button" key={a} className={on ? "ss-chip on" : "ss-chip"} aria-pressed={on} onClick={() => toggle(a)}>{on && <Check size={15} aria-hidden="true" />}{a}</button>;
          })}
        </div>
        <div className="ss-picker-options">
          <label className="ss-switch-row"><Switch checked={Boolean(search.hide)} disabled={!selected.length} onCheckedChange={value => void navigate({ search: prev => { const { hide: _hide, ...rest } = prev; return value ? { ...rest, hide: true } : rest; }, replace: true })} />Hide dishes I can’t eat</label>
          <label className="ss-switch-row"><Switch checked={remember} onCheckedChange={setRemember} />Remember on this phone</label>
        </div>
      </section>

      <div className="ss-guest-toolbar">
        <p className="ss-guest-summary" aria-live="polite">{selected.length ? <><strong>{safe} of {matching.length}</strong> dishes are safe for you</> : "Pick your allergies to see what’s safe"}</p>
        <label className="ss-guest-search"><Search size={16} aria-hidden="true" /><input aria-label="Search dishes" placeholder="Search dishes" value={search.q ?? ""} onChange={e => void navigate({ search: prev => { const { q: _q, ...rest } = prev; return e.target.value ? { ...rest, q: e.target.value } : rest; }, replace: true })} /></label>
      </div>

      {isRefetchError && <p role="alert" className="ss-guest-error">The menu couldn’t be refreshed, so it may be out of date. Ask staff before you order.</p>}

      <div className="ss-dish-list" aria-live="polite">
        {dishes.map(dish => {
          const result = dishStatus(dish, selected);
          const changed = dish.has_substitution && sameDay(dish.changed_at, now);
          return <article key={dish.id} className={`ss-dish ${result.status}`}>
            {result.status === "safe" && <div className="ss-dish-status safe"><Check size={15} aria-hidden="true" />Safe for your allergies</div>}
            {result.status === "unsafe" && <div className="ss-dish-status unsafe"><X size={15} aria-hidden="true" />Not safe: contains {result.contains.join(" and ")}</div>}
            {result.status === "ask" && <div className="ss-dish-status ask"><CircleHelp size={15} aria-hidden="true" />Ask staff: may contain {result.mayContain.join(" and ")}</div>}
            <div className="ss-dish-top"><h3>{dish.name}</h3>{dish.price !== null && <span>${Number(dish.price).toFixed(2)}</span>}</div>
            {dish.description && <p>{dish.description}</p>}
            <p className="ss-dish-tags"><strong>Contains:</strong> {dish.current_allergens.length ? dish.current_allergens.join(", ") : "No major allergens listed"}</p>
            {dish.may_contain_allergens.length > 0 && <p className="ss-dish-tags"><strong>May contain:</strong> {dish.may_contain_allergens.join(", ")}</p>}
            {changed && <p className="ss-dish-changed"><Sparkles size={14} aria-hidden="true" />{dish.added_allergens.length ? `Changed today: a supplier swap added ${dish.added_allergens.join(" and ")}` : "Changed today: a supplier swap (no new allergens)"}</p>}
          </article>;
        })}
        {!dishes.length && <div className="ss-guest-empty small">
          <p>{search.hide && selected.length ? "No dishes match all of your allergies. Ask staff what the kitchen can adjust." : "No dishes match your search."}</p>
          <Button variant="outline" onClick={() => void navigate({ search: prev => { const { q: _q, hide: _h, ...rest } = prev; return rest; }, replace: true })}>Show all dishes</Button>
        </div>}
      </div>

      <div className="ss-guest-footer">
        <p><Info size={16} aria-hidden="true" />Always tell your server about your allergy. {guestReminder}</p>
        <Button variant="outline" disabled={printing} onClick={printChart}><Printer />{printing ? "Preparing…" : "Print allergen chart"}</Button>
        {restaurant.is_demo && <p className="ss-guest-fine">Demo restaurant with fictional data. <Link to="/demo">How the demo works</Link></p>}
      </div>
    </div>
    <AllergenChart name={restaurant.name} items={data.items} updated={updated} isDemo={restaurant.is_demo} />
  </>;
}
