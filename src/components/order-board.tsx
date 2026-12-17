import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Bell, Check, ChefHat, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { allergyTicketText, money } from "@/lib/dine-in";
import { answerRequest, getOrderBoard, markPaidAtTable, moveOrder, resolveDish, type BoardOrder } from "@/lib/orders.functions";
import { retryRefund } from "@/lib/payments.functions";
import { parseAllergenList } from "@/lib/allergens";
import { useRestaurant } from "./subsafe-shell";
import { useLiveRefresh } from "./use-live-refresh";
import { useFeedbackToast } from "./use-feedback-toast";
import { WorkspaceSkeleton } from "./workspace-skeleton";
import { LocalTime } from "./local-time";

const columns = [
  { key: "server_check", title: "Server check", hint: "Confirm “may contain” dishes with the guest" },
  { key: "new", title: "New", hint: "Ready to cook" },
  { key: "cooking", title: "Cooking", hint: "" },
  { key: "ready", title: "Ready", hint: "Take to the table" },
] as const;
const next = { new: { status: "cooking", label: "Start cooking" }, cooking: { status: "ready", label: "Mark ready" }, ready: { status: "served", label: "Served" } } as const;

export function OrderBoard() {
  const { restaurant } = useRestaurant();
  const queryClient = useQueryClient();
  const key = ["staff", "orders", restaurant.id];
  const load = useServerFn(getOrderBoard);
  const board = useQuery({ queryKey: key, queryFn: () => load({ data: { restaurantId: restaurant.id } }) });
  const live = useLiveRefresh(`kitchen:${restaurant.id}`, "orders_changed", () => { void queryClient.invalidateQueries({ queryKey: key }); });
  const move = useServerFn(moveOrder);
  const resolve = useServerFn(resolveDish);
  const paid = useServerFn(markPaidAtTable);
  const answer = useServerFn(answerRequest);
  const refund = useServerFn(retryRefund);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useFeedbackToast(error, notice);

  async function run(id: string, action: () => Promise<{ ok: boolean; error?: string }>, done?: string) {
    setBusy(id); setError(""); setNotice("");
    try {
      const result = await action();
      if (!result.ok) setError(result.error ?? "That didn’t work. Try again.");
      else if (done) setNotice(done);
    } catch { setError("That didn’t work. Check the connection and try again."); }
    finally { setBusy(""); await queryClient.invalidateQueries({ queryKey: key }); }
  }

  if (board.isPending) return <WorkspaceSkeleton label="Loading orders" />;
  if (board.isError) return <div className="ss-error-box" role="alert">Orders couldn’t be loaded. <Button size="sm" variant="outline" onClick={() => void board.refetch()}>Try again</Button></div>;
  const { orders, requests } = board.data;
  const served = orders.filter((o) => o.status === "served").slice(-8).reverse();

  return <div className="ss-orders">
    <div className="ss-orders-top">
      <span className={live ? "ss-live on" : "ss-live"}><span className="ss-live-dot" aria-hidden="true" />{live ? "Live" : "Checking every few seconds"}</span>
      <span className="ss-hint">Guests order from the QR code on their table. Allergies print on every ticket.</span>
    </div>

    {requests.length > 0 && <section className="ss-requests" aria-label="Tables asking for a server">
      {requests.map((r) => <div key={r.id} className={`ss-request ${r.status}`}>
        <Bell size={18} aria-hidden="true" />
        <div><strong>Table {r.tableLabel}</strong><span>{r.reason}</span><small><LocalTime value={r.created_at} clock /></small></div>
        {r.status === "open"
          ? <Button size="sm" disabled={busy === r.id} onClick={() => void run(r.id, () => answer({ data: { restaurantId: restaurant.id, requestId: r.id, status: "on_the_way" } }))}>On my way</Button>
          : <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => void run(r.id, () => answer({ data: { restaurantId: restaurant.id, requestId: r.id, status: "done" } }))}>Done</Button>}
      </div>)}
    </section>}

    <div className="ss-order-columns">
      {columns.map((col) => {
        const list = orders.filter((o) => o.status === col.key);
        return <section key={col.key} className={`ss-order-col ${col.key}`} aria-label={col.title}>
          <header><h2>{col.title}<span>{list.length}</span></h2>{col.hint && <small>{col.hint}</small>}</header>
          {list.length === 0 && <p className="ss-col-empty">Nothing here</p>}
          {list.map((o) => <Ticket key={o.id} order={o} busy={busy}
            onMove={(status, label) => void run(o.id, () => move({ data: { restaurantId: restaurant.id, orderId: o.id, status } }), label)}
            onPaid={() => void run(o.id, () => paid({ data: { restaurantId: restaurant.id, orderId: o.id } }), `Table ${o.tableLabel} paid`)}
            onResolve={(itemId, safe) => void run(itemId, async () => {
              const result = await resolve({ data: { restaurantId: restaurant.id, itemId, safe } });
              if (result.ok && result.refund && !result.refund.sent) return { ok: false, error: `Taken off. The ${money(result.refund.cents)} refund didn’t go through yet: use “Retry refund” on the ticket.` };
              return result;
            }, safe ? "Confirmed safe with the guest" : "Taken off the order")}
            onRefund={(itemId) => void run(itemId, () => refund({ data: { restaurantId: restaurant.id, itemId } }), "Refund sent")}
          />)}
        </section>;
      })}
    </div>

    {served.length > 0 && <details className="ss-served">
      <summary>Served in the last few hours ({served.length})</summary>
      <ul>{served.map((o) => <li key={o.id}>#{o.number} · Table {o.tableLabel} · {o.items.filter((i) => i.check_status !== "removed").length} dishes · {money(o.total_cents - o.refunded_cents)} · {o.payment_status === "paid" ? "paid" : "not paid yet"}
        {o.payment_status === "pay_at_table" && <Button size="sm" variant="outline" disabled={busy === o.id} onClick={() => void run(o.id, () => paid({ data: { restaurantId: restaurant.id, orderId: o.id } }), `Table ${o.tableLabel} paid`)}>Mark paid</Button>}
      </li>)}</ul>
    </details>}
  </div>;
}

function Ticket({ order: o, busy, onMove, onPaid, onResolve, onRefund }: {
  order: BoardOrder; busy: string;
  onMove: (status: "cooking" | "ready" | "served" | "cancelled", label: string) => void;
  onPaid: () => void; onResolve: (itemId: string, safe: boolean) => void; onRefund: (itemId: string) => void;
}) {
  const allergies = parseAllergenList(o.allergies.join(","));
  const step = o.status in next ? next[o.status as keyof typeof next] : null;
  const canCancel = ["server_check", "new", "cooking"].includes(o.status) && o.payment_status !== "paid";
  return <article className="ss-ticket">
    <header>
      <strong>Table {o.tableLabel}</strong>
      <span>#{o.number} · <LocalTime value={o.created_at} clock /></span>
    </header>
    <div className={allergies.length ? "ss-ticket-allergy" : "ss-ticket-allergy none"}>
      {allergies.length ? <AlertTriangle size={16} aria-hidden="true" /> : null}{allergyTicketText(allergies)}
    </div>
    <ul className="ss-ticket-items">
      {o.items.map((i) => <li key={i.id} className={i.check_status}>
        <div><strong>{i.qty}× {i.name}</strong>
          {i.contains.length > 0 && <small>Contains {i.contains.join(", ")}</small>}
          {i.check_status === "pending" && <small className="ss-ask-line">May contain {i.may_contain.join(", ")}. Check with the guest.</small>}
          {i.check_status === "confirmed" && <small>Confirmed with the guest</small>}
          {i.check_status === "removed" && <small>Taken off{i.refund_state === "done" ? ` · ${money(i.refund_cents)} refunded` : i.refund_state === "due" ? ` · ${money(i.refund_cents)} refund pending` : ""}</small>}
        </div>
        {i.check_status === "pending" && <span className="ss-ticket-check">
          <Button size="sm" disabled={busy === i.id} onClick={() => onResolve(i.id, true)}><Check />Safe</Button>
          <Button size="sm" variant="outline" disabled={busy === i.id} onClick={() => onResolve(i.id, false)}><X />Take off</Button>
        </span>}
        {i.refund_state === "due" && <Button size="sm" variant="outline" disabled={busy === i.id} onClick={() => onRefund(i.id)}>Retry refund</Button>}
      </li>)}
    </ul>
    {o.note && <p className="ss-ticket-note">Note: {o.note}</p>}
    <footer>
      <span className={o.payment_status === "paid" ? "ss-paid on" : "ss-paid"}>{o.payment_status === "paid" ? `Paid ${money(o.total_cents - o.refunded_cents)}` : `Pay at table · ${money(o.total_cents)}`}</span>
      <span className="ss-ticket-actions">
        {o.payment_status === "pay_at_table" && <Button size="sm" variant="ghost" disabled={busy === o.id} onClick={onPaid}>Mark paid</Button>}
        {canCancel && <Button size="sm" variant="ghost" disabled={busy === o.id} onClick={() => { if (window.confirm(`Cancel order #${o.number} for table ${o.tableLabel}?`)) onMove("cancelled", "Order cancelled"); }}>Cancel</Button>}
        {step && <Button size="sm" disabled={busy === o.id} onClick={() => onMove(step.status, `#${o.number}: ${step.label.toLowerCase()}`)}>{o.status === "new" && <ChefHat />}{step.label}</Button>}
      </span>
    </footer>
  </article>;
}
