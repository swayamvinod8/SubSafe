import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Expand, ShieldCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRestaurant } from "@/components/subsafe-shell";
import { activeSwaps } from "@/lib/kitchen-data";
import { inventoryQuery } from "@/lib/subsafe";
import { endDateLabel } from "@/lib/swap-status";

// Built for a TV or tablet on the pass: big type, today's swaps only, refreshes on its own.
export function PreShiftBoard() {
  const { restaurant } = useRestaurant();
  const { data, isRefetchError } = useSuspenseQuery({ ...inventoryQuery(restaurant.id), refetchInterval: 20_000 });
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(timer); }, []);
  const swaps = activeSwaps(data, restaurant.timezone, now);
  const withAllergens = swaps.filter(s => s.log.newly_added_allergens.length || s.log.may_contain_allergens.length);
  const quiet = swaps.filter(s => !s.log.newly_added_allergens.length && !s.log.may_contain_allergens.length);
  const clock = now.toLocaleString(undefined, { timeZone: restaurant.timezone, weekday: "long", hour: "numeric", minute: "2-digit" });

  return <div className="ss-board">
    <header className="ss-board-header">
      <div><span className="ss-board-brand"><ShieldCheck size={22} aria-hidden="true" />SubSafe</span><h1>{restaurant.name} · Today’s swaps</h1></div>
      <div className="ss-board-tools">
        <span className="ss-board-clock">{clock}</span>
        <Button variant="outline" onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}><Expand />Full screen</Button>
        <Button variant="ghost" asChild><Link to="/app/$slug/kitchen" params={{ slug: restaurant.slug }}><ArrowLeft />Back</Link></Button>
      </div>
    </header>
    {isRefetchError && <p className="ss-board-offline" role="alert">Not connected. This board may be out of date.</p>}
    {!swaps.length && <div className="ss-board-clear"><CheckCircle2 size={72} aria-hidden="true" /><h2>No swaps today</h2><p>Every ingredient is the usual brand.</p></div>}
    <div className="ss-board-grid">
      {withAllergens.map(({ log, ingredient, dishes, attention }) => <article key={log.id} className="ss-board-card danger">
        <div className="ss-board-card-top"><TriangleAlert size={30} aria-hidden="true" /><span>{ingredient?.name ?? "Ingredient"}</span></div>
        <h2>{log.newly_added_allergens.length ? <>Now contains <strong>{log.newly_added_allergens.join(" + ")}</strong></> : <>May contain <strong>{log.may_contain_allergens.join(" + ")}</strong></>}</h2>
        <p className="ss-board-brandline">New brand: {log.scanned_brand}</p>
        {log.newly_added_allergens.length > 0 && log.may_contain_allergens.length > 0 && <p className="ss-board-brandline">Also may contain: {log.may_contain_allergens.join(", ")}</p>}
        <ul>{dishes.map(d => <li key={d.id}>{d.name}</li>)}</ul>
        <p className="ss-board-foot">{endDateLabel(attention.daysLeft)}</p>
      </article>)}
      {quiet.map(({ log, ingredient, dishes }) => <article key={log.id} className="ss-board-card">
        <div className="ss-board-card-top"><CheckCircle2 size={26} aria-hidden="true" /><span>{ingredient?.name ?? "Ingredient"}</span></div>
        <h2>New brand, no new allergens</h2>
        <p className="ss-board-brandline">{log.scanned_brand}</p>
        <p className="ss-board-foot">{dishes.length} {dishes.length === 1 ? "dish" : "dishes"} · menu unchanged</p>
      </article>)}
    </div>
    <footer className="ss-board-footer">Tell every server before service. Guests scanning the QR code already see these changes.</footer>
  </div>;
}
