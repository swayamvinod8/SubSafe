import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { QRCodeSVG } from "qrcode.react";
import { CreditCard, Plus, Printer, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { deleteTable, getTables, newTableCode, saveOrderingSettings, saveTable, type TablesPage as TablesData } from "@/lib/orders.functions";
import { connectStripe, refreshStripeStatus } from "@/lib/payments.functions";
import { useRestaurant } from "./subsafe-shell";
import { useFeedbackToast } from "./use-feedback-toast";
import { WorkspaceSkeleton } from "./workspace-skeleton";

export function TablesPage() {
  const { restaurant, canEdit, role } = useRestaurant();
  const queryClient = useQueryClient();
  const key = ["staff", "tables", restaurant.id];
  const load = useServerFn(getTables);
  const tables = useQuery({ queryKey: key, queryFn: () => load({ data: { restaurantId: restaurant.id } }) });
  const save = useServerFn(saveTable);
  const rotate = useServerFn(newTableCode);
  const remove = useServerFn(deleteTable);
  const [origin, setOrigin] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useFeedbackToast(error, notice);
  useEffect(() => { setOrigin(window.location.origin); }, []);

  async function run(id: string, action: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(id); setError(""); setNotice("");
    try {
      const result = await action();
      if (result.ok) setNotice(done); else setError(result.error ?? "That didn’t work.");
      return result.ok;
    } catch { setError("That didn’t work. Check the connection."); return false; }
    finally { setBusy(""); await queryClient.invalidateQueries({ queryKey: key }); }
  }

  if (tables.isPending) return <WorkspaceSkeleton label="Loading tables" />;
  if (tables.isError) return <div className="ss-error-box" role="alert">Tables couldn’t be loaded.</div>;
  const { tables: list, settings } = tables.data;

  return <div className="ss-tables-page">
    {canEdit && <OrderingSettings settings={settings} owner={role === "owner"} onSaved={() => void queryClient.invalidateQueries({ queryKey: key })} />}

    <section className="ss-panel">
      <div className="section-heading"><h2>Tables</h2>
        <Button variant="outline" onClick={() => window.print()} disabled={!list.length}><Printer />Print QR codes</Button>
      </div>
      <p className="ss-hint">Each table gets its own code, so orders arrive with the table number. If a printed code is lost or copied, make a new one: the old code stops working.</p>
      {canEdit && <form className="ss-add-table" onSubmit={async (e) => {
        e.preventDefault();
        if (await run("add", () => save({ data: { restaurantId: restaurant.id, tableId: null, label, active: true } }), `Table ${label.trim()} added`)) setLabel("");
      }}>
        <label htmlFor="table-label" className="sr-only">Table name</label>
        <input id="table-label" placeholder="Table name, like 14 or Patio 2" maxLength={40} required value={label} onChange={(e) => setLabel(e.target.value)} />
        <Button type="submit" disabled={busy === "add"}><Plus />Add table</Button>
      </form>}
      {list.length === 0 && <div className="ss-empty-card"><p>No tables yet. Add one for each table, bar seat or counter spot.</p></div>}
      <div className="ss-qr-grid">
        {list.map((t) => {
          const url = origin ? `${origin}/t/${t.code}` : "";
          return <article key={t.id} className={t.active ? "ss-qr-card" : "ss-qr-card off"}>
            <div className="ss-qr-print">
              {url && <QRCodeSVG value={url} size={150} level="M" marginSize={2} bgColor="var(--qr-paper)" fgColor="var(--qr-ink)" title={`Order from table ${t.label}`} />}
              <strong>Table {t.label}</strong>
              <span>Scan to see what’s safe for your allergies and order</span>
            </div>
            <div className="ss-qr-controls">
              <a href={url} target="_blank" rel="noreferrer" className="ss-qr-link">/t/{t.code}</a>
              {canEdit && <>
                <label className="ss-switch-row"><Switch checked={t.active} disabled={busy === t.id} onCheckedChange={(on) => void run(t.id, () => save({ data: { restaurantId: restaurant.id, tableId: t.id, label: t.label, active: on } }), on ? `Table ${t.label} is on` : `Table ${t.label} is off`)} />Taking orders</label>
                <span className="ss-qr-buttons">
                  <Button size="sm" variant="outline" disabled={busy === t.id} onClick={() => { if (window.confirm(`Make a new code for table ${t.label}? The printed code stops working.`)) void run(t.id, () => rotate({ data: { restaurantId: restaurant.id, tableId: t.id } }), "New code made. Print it for the table."); }}><RefreshCw />New code</Button>
                  <Button size="sm" variant="ghost" aria-label={`Remove table ${t.label}`} disabled={busy === t.id} onClick={() => { if (window.confirm(`Remove table ${t.label}?`)) void run(t.id, () => remove({ data: { restaurantId: restaurant.id, tableId: t.id } }), `Table ${t.label} removed`); }}><Trash2 /></Button>
                </span>
              </>}
            </div>
          </article>;
        })}
      </div>
    </section>
  </div>;
}

function OrderingSettings({ settings, owner, onSaved }: { settings: TablesData["settings"]; owner: boolean; onSaved: () => void }) {
  const { restaurant } = useRestaurant();
  const save = useServerFn(saveOrderingSettings);
  const connect = useServerFn(connectStripe);
  const refresh = useServerFn(refreshStripeStatus);
  const [ordering, setOrdering] = useState(settings.orderingEnabled);
  const [tax, setTax] = useState(String(Math.round(settings.taxRate * 10000) / 100));
  const [cuisine, setCuisine] = useState(settings.cuisine);
  const [listed, setListed] = useState(settings.listed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useFeedbackToast(error, notice);

  // Back from Stripe's sign-up: check whether the account can take payments now.
  useEffect(() => {
    if (!settings.stripeConnected || settings.paymentsReady) return;
    void refresh({ data: { restaurantId: restaurant.id } }).then((r) => { if (r.ready) onSaved(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.stripeConnected, settings.paymentsReady, restaurant.id]);

  if (settings.isDemo) return <section className="ss-panel"><h2>Ordering</h2><p className="ss-hint">The demo restaurant takes orders with pay-at-the-table only. Settings and card payments are off here.</p></section>;
  return <section className="ss-panel">
    <h2>Ordering from the table</h2>
    <form className="ss-settings-form" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setError(""); setNotice("");
      const result = await save({ data: { restaurantId: restaurant.id, orderingEnabled: ordering, taxRatePercent: Number(tax) || 0, cuisine, listed } });
      setBusy(false);
      if (result.ok) { setNotice("Saved"); onSaved(); } else setError(result.error);
    }}>
      <label className="ss-switch-row"><Switch checked={ordering} onCheckedChange={setOrdering} />Guests can order from their table</label>
      <label className="ss-switch-row"><Switch checked={listed} onCheckedChange={setListed} />Show this restaurant on the SubSafe homepage</label>
      <div className="ss-settings-fields">
        <label>Sales tax (%)<input type="number" inputMode="decimal" min={0} max={20} step={0.01} value={tax} onChange={(e) => setTax(e.target.value)} /></label>
        <label>Cuisine<input maxLength={60} placeholder="Thai, pizza, brunch…" value={cuisine} onChange={(e) => setCuisine(e.target.value)} /></label>
      </div>
      <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
    </form>
    <div className="ss-payments">
      <CreditCard size={20} aria-hidden="true" />
      <div>
        <strong>{settings.paymentsReady ? "Card payments are on" : settings.stripeConnected ? "Finish setting up Stripe" : "Card payments are off"}</strong>
        <span>{settings.paymentsReady ? "Guests pay in the app. Money goes to your Stripe account. Dishes taken off after a server check are refunded automatically." : "Until then, guests order in the app and pay their server at the end."}</span>
      </div>
      {owner && !settings.paymentsReady && <Button variant="outline" disabled={busy} onClick={async () => {
        setBusy(true); setError("");
        const result = await connect({ data: { restaurantId: restaurant.id, slug: restaurant.slug } });
        setBusy(false);
        if (result.ok) window.location.assign(result.url); else setError(result.error);
      }}>{settings.stripeConnected ? "Continue on Stripe" : "Connect Stripe"}</Button>}
    </div>
  </section>;
}
