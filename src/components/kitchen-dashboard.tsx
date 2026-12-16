import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Check, ClipboardList, Copy, FileText, History, Monitor, RefreshCw, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AllergenTags, useRestaurant } from "@/components/subsafe-shell";
import { MenuQr } from "@/components/menu-qr";
import { AuditPhoto } from "@/components/audit-photo";
import { SwapCheckin } from "@/components/swap-checkin";
import { kitchenSummary, shiftBriefing } from "@/lib/kitchen-data";
import { endedLabel, sourceLabel } from "@/lib/compliance-report";
import { instantMatchPercent } from "@/lib/product-library";
import { inventoryQuery, networkQuery, productLibraryQuery } from "@/lib/subsafe";
import { LocalTime } from './local-time';
import { useFeedbackToast } from './use-feedback-toast';

export function KitchenDashboard() {
  const { restaurant, canEdit } = useRestaurant();
  const { data, refetch, isFetching, isRefetchError } = useSuspenseQuery({ ...inventoryQuery(restaurant.id), refetchInterval: 15_000 });
  const library = useQuery(productLibraryQuery(restaurant.id));
  const network = useQuery({ ...networkQuery(restaurant.id), enabled: Boolean(restaurant.distributor_route), refetchInterval: 30_000 });
  const [now, setNow] = useState(() => new Date());
  const [copied, setCopied] = useState(false);
  useFeedbackToast(isRefetchError ? 'Kitchen records could not be refreshed. Check your connection before briefing the team.' : '');
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(timer); }, []);
  const summary = kitchenSummary(data, restaurant.timezone, now);
  const briefing = shiftBriefing(data, restaurant.timezone, now);
  useEffect(() => { setCopied(false); }, [briefing]);
  const openAlerts = (network.data?.alerts ?? []).filter(a => !a.resolved_at && a.from_restaurant_id !== restaurant.id && !(network.data?.acks ?? []).some(ack => ack.alert_id === a.id && ack.restaurant_id === restaurant.id));
  const stats = library.data?.stats;

  return <div className="kitchen-dashboard">
    <div className="ss-quick-links">
      <Button asChild><Link to="/app/$slug/board" params={{ slug: restaurant.slug }}><Monitor />Open pre-shift board</Link></Button>
      <Button variant="outline" asChild><Link to="/app/$slug/report" params={{ slug: restaurant.slug }} search={{ days: 7 }}><FileText />Allergen report</Link></Button>
      {restaurant.distributor_route && <Button variant="outline" asChild><Link to="/app/$slug/network" params={{ slug: restaurant.slug }}><Truck />Route alerts{openAlerts.length > 0 && <span className="ss-badge-count">{openAlerts.length}</span>}</Link></Button>}
      <Button variant="ghost" disabled={isFetching} onClick={() => void refetch()}><RefreshCw className={isFetching ? "loading-spin" : ""} />Refresh</Button>
    </div>

    <dl className="kitchen-summary-strip">
      <div><dt>Swaps in use</dt><dd>{summary.activeCount}</dd></div>
      <div><dt>Dishes affected</dt><dd>{summary.affectedCount}</dd></div>
      <div><dt>Deliveries checked today</dt><dd>{summary.checksToday}</dd></div>
      <div><dt>Instant matches</dt><dd>{stats ? `${instantMatchPercent(stats.aiScans, stats.instantMatches)}%` : "—"}</dd><small>{stats ? `${stats.productCount} products in the shared library` : "Shared product library"}</small></div>
    </dl>

    {(summary.needsCheck.length > 0 || openAlerts.length > 0 || summary.unverified.length > 0) && <section className="ss-attention" aria-labelledby="attention-heading">
      <h2 id="attention-heading"><AlertTriangle size={18} aria-hidden="true" />Needs attention</h2>
      {summary.needsCheck.map(s => <SwapCheckin key={s.log.id} log={s.log} ingredientName={s.ingredient?.name ?? "Ingredient"} attention={s.attention} />)}
      {openAlerts.map(a => <div key={a.id} className="ss-checkin">
        <p className="ss-checkin-question"><Truck size={16} aria-hidden="true" /><span><strong>Heads-up from your route:</strong> {a.product_name} ({a.base_ingredient}) adds {a.new_allergens.join(", ")}. Check today’s delivery.</span></p>
        <div className="ss-checkin-actions"><Button size="sm" variant="outline" asChild><Link to="/app/$slug/network" params={{ slug: restaurant.slug }}>Review alert<ArrowRight /></Link></Button></div>
      </div>)}
      {summary.unverified.length > 0 && <div className="ss-checkin">
        <p className="ss-checkin-question"><AlertTriangle size={16} aria-hidden="true" /><span><strong>{summary.unverified.length} {summary.unverified.length === 1 ? "ingredient has" : "ingredients have"} no confirmed allergens yet:</strong> {summary.unverified.map(i => i.name).join(", ")}.</span></p>
        {canEdit && <div className="ss-checkin-actions"><Button size="sm" variant="outline" asChild><Link to="/app/$slug/menu" params={{ slug: restaurant.slug }}>Fill them in<ArrowRight /></Link></Button></div>}
      </div>}
    </section>}

    <div className="kitchen-shift-layout">
      <section className="kitchen-briefing" aria-label="Pre-shift briefing">
        <div className="section-heading"><div><ClipboardList size={20} /><h2>Pre-shift briefing</h2></div>
          <Button variant="outline" size="sm" disabled={!briefing || isRefetchError} onClick={async () => {
            try { await navigator.clipboard.writeText(briefing); setCopied(true); } catch { setCopied(false); }
          }}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy for group chat"}</Button></div>
        {summary.swaps.length ? summary.swaps.map(({ log, ingredient, dishes, attention }) => <article className="shift-update" key={log.id}>
          <div className="shift-update-heading"><span className="eyebrow">{ingredient?.name ?? "Ingredient"}</span><span className="audit-status active">{attention.daysLeft === null ? "IN USE" : attention.overdue ? "PAST END DATE" : "IN USE"}</span></div>
          <p><strong>Now {log.scanned_brand}.</strong> {log.newly_added_allergens.length ? `Adds ${log.newly_added_allergens.join(", ")}.` : "No new allergens."} {dishes.length ? `Dishes: ${dishes.map(d => d.name).join(", ")}.` : ""}</p>
          {log.newly_added_allergens.length > 0 && <AllergenTags values={log.newly_added_allergens} />}
          {log.may_contain_allergens.length > 0 && <small>Separate “may contain” warning: {log.may_contain_allergens.join(", ")}</small>}
        </article>) : <div className="briefing-empty"><ClipboardList size={28} /><h3>No swaps today</h3><p>Every ingredient is the usual brand. Swaps logged at the dock show up here.</p></div>}
      </section>
      <MenuQr slug={restaurant.slug} />
    </div>

    <section className="inventory-section" aria-label="Swap history">
      <div className="section-heading"><div><History size={20} /><h2>Swap history</h2></div><span className="subtle-badge">{data.logs.length} {data.logs.length === 1 ? "RECORD" : "RECORDS"}</span></div>
      {data.logs.length ? <div className="audit-table-wrap"><table className="audit-table"><thead><tr><th>When</th><th>Ingredient / brand</th><th>New allergens</th><th>Dishes</th><th>How</th><th>Status</th><th>Photo</th></tr></thead><tbody>{data.logs.slice(0, 50).map(log => <tr key={log.id}>
        <td><LocalTime value={log.created_at} />{log.ended_at && <small>Ended <LocalTime value={log.ended_at} /></small>}</td>
        <td><strong>{data.ingredients.find(i => i.id === log.ingredient_id)?.name ?? "Ingredient removed"}</strong><span>{log.scanned_brand}</span></td>
        <td>{log.newly_added_allergens.length ? <AllergenTags values={log.newly_added_allergens} /> : <span>None</span>}{log.may_contain_allergens.length > 0 && <small>May contain: {log.may_contain_allergens.join(", ")}</small>}</td>
        <td>{log.affected_menu_items.length}</td><td><span className="audit-source">{sourceLabel(log.source)}</span></td>
        <td><span className={`audit-status ${log.status === "ACTIVE" ? "active" : "reverted"}`}>{log.status === "ACTIVE" ? "In use" : endedLabel(log.ended_reason)}</span></td>
        <td>{log.source === "PHOTO" && log.photo_url ? <AuditPhoto path={log.photo_url} brand={log.scanned_brand} /> : <span>—</span>}</td>
      </tr>)}</tbody></table></div> : <div className="history-empty"><History /><h3>No swaps logged yet</h3><p>Every swap checked at the dock is kept here with who published it and when.</p></div>}
    </section>
  </div>;
}
