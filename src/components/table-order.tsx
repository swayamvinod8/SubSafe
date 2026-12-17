import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Bell, Check, ChevronRight, Minus, Plus, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { allergens, allergenListParam, parseAllergenList, type Allergen } from "@/lib/allergens";
import { dishStatus, rememberedAllergiesKey, safeCount, sortForGuest } from "@/lib/guest-allergens";
import { allergyTicketText, callReasons, cartCount, cartKey, estimateTotals, getGuestToken, money, orderSteps, priceCents, readCart, setQty, tableStatusSchema, tipChoices, type Cart } from "@/lib/dine-in";
import type { TableMenu } from "@/lib/subsafe.functions";
import { startCardPayment } from "@/lib/payments.functions";
import { useStaff } from "./subsafe-shell";
import { useLiveRefresh } from "./use-live-refresh";
import { useFeedbackToast } from "./use-feedback-toast";

type Screen = "welcome" | "menu" | "cart" | "orders";

function friendly(error: { message?: string; code?: string } | null, fallback: string) {
  return error && (error.code === "P0001" || error.code === "42501") && error.message ? error.message : fallback;
}

export function TableOrder({ code, menu }: { code: string; menu: TableMenu }) {
  const staff = useStaff();
  const startPayment = useServerFn(startCardPayment);
  const [screen, setScreen] = useState<Screen>("menu");
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState("");
  const [mine, setMine] = useState<Allergen[]>([]);
  const [cart, setCart] = useState<Cart>({});
  const [tip, setTip] = useState<number>(18);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [calling, setCalling] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  useFeedbackToast(error);

  // Restore this phone's allergies, cart and guest id; first-time guests start on the allergy screen.
  useEffect(() => {
    setToken(getGuestToken(window.localStorage));
    let saved: Allergen[] = [];
    let seen = false;
    try {
      const raw = window.localStorage.getItem(rememberedAllergiesKey);
      seen = raw !== null;
      saved = parseAllergenList(raw);
      setCart(readCart(window.sessionStorage.getItem(cartKey(code))));
    } catch { /* storage blocked: start fresh */ }
    setMine(saved);
    // Back from Stripe checkout: show the order they just paid for.
    if (new URLSearchParams(window.location.search).has("paid")) setScreen("orders");
    else if (!seen) setScreen("welcome");
    setReady(true);
  }, [code]);
  // A signed-in diner's profile wins over what this phone remembers.
  useEffect(() => {
    if (!staff.userId) { setProfileSaved(false); return; }
    void supabase.from("diner_profiles").select("allergies").maybeSingle().then(({ data }) => {
      if (data) { setMine(parseAllergenList(data.allergies.join(","))); setProfileSaved(true); }
    });
  }, [staff.userId]);
  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(rememberedAllergiesKey, allergenListParam(mine));
      window.sessionStorage.setItem(cartKey(code), JSON.stringify(cart));
    } catch { /* ignore */ }
  }, [mine, cart, code, ready]);

  const status = useQuery({
    queryKey: ["table-status", code, token],
    enabled: Boolean(token),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("guest_table_status", { p_code: code, p_guest_token: token });
      if (error) throw new Error("Your orders could not be loaded.");
      return tableStatusSchema.parse(data);
    },
  });
  useLiveRefresh(token ? `table:${menu.table.id}` : undefined, "table_changed", () => { void status.refetch(); });
  const orders = status.data?.orders ?? [];
  const request = status.data?.request ?? null;
  const activeOrders = orders.filter((o) => o.status !== "served" && o.status !== "cancelled");

  const dishes = useMemo(() => sortForGuest(menu.items, mine), [menu.items, mine]);
  const lines = menu.items.filter((d) => cart[d.id]).map((d) => {
    const r = dishStatus(d, mine);
    // A dish can turn unsafe after it was added (allergies changed, or a supplier swap).
    return { dish: d, qty: cart[d.id]!, cents: priceCents(d.price) ?? 0, check: r.status === "ask", blocked: r.status === "unsafe" ? r.contains : null };
  });
  const subtotal = lines.reduce((n, l) => n + l.cents * l.qty, 0);
  const totals = estimateTotals(subtotal, menu.restaurant.taxRate, tip);
  const count = cartCount(cart);
  const checks = lines.filter((l) => l.check).map((l) => l.dish.name);
  const blocked = lines.filter((l) => l.blocked);
  const canOrder = menu.restaurant.orderingEnabled;

  async function saveProfile() {
    const { error } = await supabase.rpc("save_my_allergies", { p_allergies: mine });
    if (error) setError(friendly(error, "Your allergies could not be saved to your profile."));
    else setProfileSaved(true);
  }
  async function placeOrder() {
    setBusy(true); setError("");
    try {
      // Drop anything that became unsafe since it was added (allergies changed, or a supplier swap).
      if (blocked.length) { setError(`Remove ${blocked.map((l) => l.dish.name).join(" and ")} first. It contains your allergens.`); return; }
      const items = lines.map((l) => ({ id: l.dish.id, qty: l.qty }));
      const { data, error } = await supabase.rpc("place_order", { p_code: code, p_guest_token: token, p_allergies: mine, p_items: items, p_tip_percent: tip, p_note: note });
      if (error) { setError(friendly(error, "Your order could not be sent. Nothing was charged. Try again.")); return; }
      const placed = data as { orderId: string; cardPayment: boolean };
      setCart({}); setNote("");
      if (placed.cardPayment) {
        const payment = await startPayment({ data: { code, orderId: placed.orderId, guestToken: token } });
        if (!payment.ok) { setError(payment.error); setScreen("orders"); await status.refetch(); return; }
        window.location.assign(payment.url);
        return;
      }
      setScreen("orders");
      await status.refetch();
    } catch {
      setError("Your order could not be sent. Check your connection. Nothing was charged.");
    } finally { setBusy(false); }
  }
  async function call(reason: string) {
    const { error } = await supabase.rpc("call_server", { p_code: code, p_guest_token: token, p_reason: reason });
    if (error) setError(friendly(error, "The request didn’t go through. Wave to a server, or try again."));
    await status.refetch();
  }
  async function cancelCall() {
    if (!request) return;
    await supabase.rpc("cancel_call", { p_request_id: request.id, p_guest_token: token });
    await status.refetch();
  }
  const toggle = (a: Allergen) => setMine((m) => m.includes(a) ? m.filter((x) => x !== a) : [...m, a]);

  return <div className="ss-table">
    <header className="ss-table-header">
      <div>
        <div className="ss-guest-brand"><ShieldCheck size={15} aria-hidden="true" /> SubSafe menu{menu.restaurant.isDemo && <Link to="/demo" className="ss-demo-pill">Demo</Link>}</div>
        <h1>{menu.restaurant.name}</h1>
        <p>Table {menu.table.label}</p>
      </div>
      <Button variant="outline" onClick={() => setCalling(true)} aria-label="Call a server"><Bell />{request ? "Server called" : "Server"}</Button>
    </header>

    {screen !== "welcome" && <nav className="ss-table-tabs" aria-label="Sections">
      <button type="button" aria-current={screen === "menu" || screen === "cart" ? "page" : undefined} onClick={() => setScreen("menu")}>Menu</button>
      <button type="button" aria-current={screen === "orders" ? "page" : undefined} onClick={() => setScreen("orders")}>Your orders{activeOrders.length > 0 && <span className="ss-badge-count">{activeOrders.length}</span>}</button>
    </nav>}

    {screen === "welcome" && <section className="ss-table-body" aria-labelledby="allergy-heading">
      <div className="ss-allergy-picker">
        <h2 id="allergy-heading">Your allergies</h2>
        <p>Tap all that apply. Your server and the kitchen will see them on your order.</p>
        <AllergyChips mine={mine} toggle={toggle} />
      </div>
      <ProfileCard signedIn={Boolean(staff.userId)} saved={profileSaved} onSave={saveProfile} code={code} />
      <div className="ss-table-bar"><Button size="lg" className="w-full" onClick={() => setScreen("menu")}>{mine.length ? `See the menu · ${safeCount(menu.items, mine)} of ${menu.items.length} dishes safe` : "I have no allergies · see the menu"}</Button></div>
    </section>}

    {screen === "menu" && <section className="ss-table-body" aria-label="Menu">
      <button type="button" className="ss-avoiding" onClick={() => setScreen("welcome")}>{mine.length ? `Avoiding: ${mine.join(", ")}` : "No allergies set"} · Edit</button>
      {!canOrder && <p className="ss-warn">This restaurant isn’t taking orders from the table right now. You can still check what’s safe, then order with a server.</p>}
      {mine.length > 0 && <p className="ss-guest-summary"><strong>{safeCount(menu.items, mine)} of {menu.items.length}</strong> dishes are safe for you · safe dishes first</p>}
      <div className="ss-dish-list">
        {dishes.map((d) => {
          const r = dishStatus(d, mine);
          const qty = cart[d.id] ?? 0;
          const orderable = canOrder && d.price !== null;
          return <article key={d.id} className={`ss-dish ${r.status}`}>
            {r.status === "safe" && <div className="ss-dish-status safe"><Check size={14} aria-hidden="true" />Safe for you</div>}
            {r.status === "ask" && <div className="ss-dish-status ask">May contain {r.mayContain.join(", ")} · a server confirms before it’s cooked</div>}
            {r.status === "unsafe" && <div className="ss-dish-status unsafe"><X size={14} aria-hidden="true" />Contains {r.contains.join(", ")}</div>}
            <div className="ss-dish-top"><h3>{d.name}</h3>{d.price !== null && <span>{money(priceCents(d.price)!)}</span>}</div>
            {d.description && <p>{d.description}</p>}
            <div className="ss-dish-actions">
              <span className="ss-dish-tags">{d.current_allergens.length ? `Contains ${d.current_allergens.join(", ")}` : "No major allergens listed"}</span>
              {r.status === "unsafe"
                ? <Button variant="outline" size="sm" className="ss-ask-btn" onClick={() => { setCalling(true); void call(`Can the ${d.name} be made without ${r.contains.join(" and ")}?`); }}>Ask a server</Button>
                : orderable && (qty
                  ? <span className="ss-qty"><button type="button" aria-label={`One less ${d.name}`} onClick={() => setCart((c) => setQty(c, d.id, qty - 1))}><Minus size={16} /></button><span>{qty}</span><button type="button" aria-label={`One more ${d.name}`} onClick={() => setCart((c) => setQty(c, d.id, qty + 1))}><Plus size={16} /></button></span>
                  : <Button size="sm" onClick={() => setCart((c) => setQty(c, d.id, 1))}><Plus />Add</Button>)}
            </div>
          </article>;
        })}
      </div>
      {count > 0 && <div className="ss-table-bar"><Button size="lg" className="w-full ss-cart-btn" onClick={() => setScreen("cart")}><span>View order · {count} {count === 1 ? "item" : "items"}</span><span>{money(subtotal)}</span></Button></div>}
    </section>}

    {screen === "cart" && <section className="ss-table-body" aria-labelledby="cart-heading">
      <div className="ss-table-subhead"><Button variant="ghost" size="sm" onClick={() => setScreen("menu")}><ArrowLeft />Menu</Button><h2 id="cart-heading">Your order</h2></div>
      {lines.length === 0 && <p>Your order is empty.</p>}
      {lines.map((l) => <div key={l.dish.id} className={l.blocked ? "ss-cart-line blocked" : "ss-cart-line"}>
        <div><strong>{l.dish.name}</strong><span>{money(l.cents * l.qty)}</span></div>
        <div>
          <span className="ss-qty"><button type="button" aria-label="One less" onClick={() => setCart((c) => setQty(c, l.dish.id, l.qty - 1))}><Minus size={16} /></button><span>{l.qty}</span><button type="button" aria-label="One more" onClick={() => setCart((c) => setQty(c, l.dish.id, l.qty + 1))}><Plus size={16} /></button></span>
          {l.check && <span className="ss-check-tag">Server will confirm</span>}
          {l.blocked && <Button size="sm" variant="outline" onClick={() => setCart((c) => setQty(c, l.dish.id, 0))}><X />Remove</Button>}
        </div>
        {l.blocked && <p className="ss-blocked-note">Contains {l.blocked.join(" and ")}, so it can’t be ordered from the table. Remove it, or ask a server.</p>}
      </div>)}
      <div className="ss-ticket-preview"><span>ON YOUR KITCHEN TICKET</span><strong>{allergyTicketText(mine)}</strong></div>
      {blocked.length > 0 && <p className="ss-warn danger" role="alert">{blocked.map((l) => l.dish.name).join(" and ")} {blocked.length === 1 ? "contains" : "contain"} your allergens. Remove {blocked.length === 1 ? "it" : "them"} to send your order.</p>}
      {checks.length > 0 && <p className="ss-warn">A server will stop by to confirm {checks.join(" and ")} before it’s cooked. If it can’t be made safely, it’s taken off{menu.restaurant.cardPayments ? " and refunded" : " your bill"}.</p>}
      <label className="ss-field-row" htmlFor="order-note">Note for the kitchen (optional)</label>
      <textarea id="order-note" className="ss-note-input" maxLength={300} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="No onions, please" />
      <span className="ss-field-row">Tip</span>
      <div className="ss-tip-row" role="group" aria-label="Tip">{tipChoices.map((p) => <button type="button" key={p} aria-pressed={tip === p} className={tip === p ? "on" : ""} onClick={() => setTip(p)}>{p ? `${p}%` : "None"}</button>)}</div>
      <dl className="ss-totals">
        <div><dt>Subtotal</dt><dd>{money(totals.subtotal)}</dd></div>
        <div><dt>Tax</dt><dd>{money(totals.tax)}</dd></div>
        <div><dt>Tip</dt><dd>{money(totals.tip)}</dd></div>
        <div className="total"><dt>Total</dt><dd>{money(totals.total)}</dd></div>
      </dl>
      <div className="ss-table-bar">
        <Button size="lg" className="w-full" disabled={busy || !lines.length || !canOrder || blocked.length > 0} onClick={() => void placeOrder()}>
          {busy ? "Sending…" : menu.restaurant.cardPayments ? `Pay ${money(totals.total)} and send to kitchen` : "Send order to the kitchen"}
        </Button>
        <span className="ss-hint">{menu.restaurant.cardPayments ? "Card, Apple Pay or Google Pay, through Stripe." : "You’ll pay your server at the end."}</span>
      </div>
    </section>}

    {screen === "orders" && <section className="ss-table-body" aria-label="Your orders">
      {orders.length === 0 && <div className="ss-empty-card"><p>No orders from this phone yet.</p><Button onClick={() => setScreen("menu")}>See the menu</Button></div>}
      {orders.map((o) => <article key={o.id} className="ss-order-card">
        <header><strong>Order #{o.number}</strong><span>{o.items.length} {o.items.length === 1 ? "dish" : "dishes"} · {money(o.totalCents - o.refundedCents)}</span></header>
        <ol>{orderSteps(o).map((s) => <li key={s.title} className={s.state}><span aria-hidden="true">{s.state === "done" ? <Check size={14} /> : ""}</span><div><strong>{s.title}</strong>{s.detail && <small>{s.detail}</small>}</div></li>)}</ol>
        <ul className="ss-order-items">{o.items.map((i) => <li key={i.id} className={i.checkStatus === "removed" ? "removed" : ""}>{i.qty}× {i.name}{i.checkStatus === "pending" && " · checking"}{i.checkStatus === "removed" && " · taken off"}</li>)}</ul>
      </article>)}
      {orders.length > 0 && <div className="ss-table-bar ss-two"><Button variant="outline" size="lg" onClick={() => setScreen("menu")}>Order more</Button><Button size="lg" onClick={() => setCalling(true)}>Call a server</Button></div>}
    </section>}

    {calling && <div className="ss-sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setCalling(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="call-heading" className="ss-sheet">
        {request ? <div className="ss-sheet-done">
          <span className="ss-sheet-check"><Check size={26} aria-hidden="true" /></span>
          <h2 id="call-heading">{request.status === "on_the_way" ? "A server is on the way" : "Your server has been asked"}</h2>
          <p>“{request.reason}” · Table {menu.table.label}</p>
          <Button variant="outline" onClick={() => void cancelCall()}>Cancel request</Button>
        </div> : <>
          <h2 id="call-heading">Call a server to Table {menu.table.label}</h2>
          {callReasons.map((r) => <button type="button" key={r} className="ss-sheet-option" onClick={() => void call(r)}>{r}<ChevronRight size={18} aria-hidden="true" /></button>)}
        </>}
        <Button variant="ghost" onClick={() => setCalling(false)}>Close</Button>
      </section>
    </div>}
  </div>;
}

function AllergyChips({ mine, toggle }: { mine: Allergen[]; toggle: (a: Allergen) => void }) {
  return <div className="ss-chips" role="group" aria-label="Your allergies">
    {allergens.map((a) => { const on = mine.includes(a); return <button type="button" key={a} className={on ? "ss-chip on" : "ss-chip"} aria-pressed={on} onClick={() => toggle(a)}>{on && <Check size={15} aria-hidden="true" />}{a}</button>; })}
  </div>;
}

function ProfileCard({ signedIn, saved, onSave, code }: { signedIn: boolean; saved: boolean; onSave: () => Promise<void>; code: string }) {
  if (saved) return <p className="ss-profile-saved"><Check size={16} aria-hidden="true" />Saved to your SubSafe profile. <button type="button" onClick={() => void onSave()}>Update it</button></p>;
  return <div className="ss-profile-card">
    <strong>Save them to a free SubSafe profile</strong>
    <span>Your allergies follow you to every SubSafe restaurant. No account needed to order.</span>
    {signedIn ? <Button variant="outline" onClick={() => void onSave()}>Save to my profile</Button>
      : <Button variant="outline" asChild><Link to="/me" search={{ next: `/t/${code}` }}>Continue with email</Link></Button>}
  </div>;
}
