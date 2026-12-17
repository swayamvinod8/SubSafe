import { z } from "zod";
import { allergens, type Allergen } from "./allergens";

export const guestTokenKey = "subsafe:guest-token";
export const cartKey = (code: string) => `subsafe:cart:${code}`;
export const tipChoices = [15, 18, 20, 0] as const;
export const callReasons = ["Allergy question", "Help with my order", "Something’s not right", "Just need a person"] as const;

export function money(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}
export function priceCents(price: number | null) {
  return price === null ? null : Math.round(price * 100);
}

// Same rounding as place_order in the database, so the total on the phone matches the charge.
export function estimateTotals(subtotalCents: number, taxRate: number, tipPercent: number) {
  const tax = Math.round(subtotalCents * taxRate);
  const tip = Math.round((subtotalCents * tipPercent) / 100);
  return { subtotal: subtotalCents, tax, tip, total: subtotalCents + tax + tip };
}

export type Cart = Record<string, number>;
export function setQty(cart: Cart, id: string, qty: number): Cart {
  const next = { ...cart };
  if (qty <= 0) delete next[id];
  else next[id] = Math.min(qty, 20);
  return next;
}
export function cartCount(cart: Cart) {
  return Object.values(cart).reduce((n, q) => n + q, 0);
}
export function readCart(raw: string | null): Cart {
  try {
    const parsed = z.record(z.string().uuid(), z.number().int().min(1).max(20)).parse(JSON.parse(raw ?? "{}"));
    return Object.fromEntries(Object.entries(parsed).slice(0, 20));
  } catch {
    return {};
  }
}

// A per-phone id that lets this phone see its own orders and call requests at a table.
export function getGuestToken(storage: Pick<Storage, "getItem" | "setItem"> | null) {
  try {
    const saved = storage?.getItem(guestTokenKey);
    if (saved && z.string().uuid().safeParse(saved).success) return saved;
    const fresh = crypto.randomUUID();
    storage?.setItem(guestTokenKey, fresh);
    return fresh;
  } catch {
    return crypto.randomUUID();
  }
}

const orderSchema = z.object({
  id: z.string().uuid(),
  number: z.number(),
  status: z.enum(["awaiting_payment", "server_check", "new", "cooking", "ready", "served", "cancelled"]),
  paymentStatus: z.enum(["unpaid", "pay_at_table", "paid"]),
  allergies: z.array(z.enum(allergens)),
  subtotalCents: z.number(),
  taxCents: z.number(),
  tipCents: z.number(),
  totalCents: z.number(),
  refundedCents: z.number(),
  tableLabel: z.string(),
  createdAt: z.string(),
  items: z.array(z.object({
    id: z.string().uuid(),
    name: z.string(),
    qty: z.number(),
    unitPriceCents: z.number(),
    checkStatus: z.enum(["none", "pending", "confirmed", "removed"]),
    mayContain: z.array(z.enum(allergens)),
  })).nullable().transform((items) => items ?? []),
});
export const tableStatusSchema = z.object({
  orders: z.array(orderSchema),
  request: z.object({ id: z.string().uuid(), reason: z.string(), status: z.enum(["open", "on_the_way"]), createdAt: z.string() }).nullable(),
}).nullable();
export type GuestOrder = z.infer<typeof orderSchema>;
export type TableStatus = z.infer<typeof tableStatusSchema>;

export type Step = { title: string; detail: string; state: "done" | "now" | "later" };
// What the guest sees about one order, in order of what happens.
export function orderSteps(order: GuestOrder): Step[] {
  const pending = order.items.filter((i) => i.checkStatus === "pending").map((i) => i.name);
  const removed = order.items.filter((i) => i.checkStatus === "removed").map((i) => i.name);
  const allergyLine = order.allergies.length ? `Marked ALLERGY: ${order.allergies.join(", ").toUpperCase()}` : "No allergies on this order";
  if (order.status === "cancelled") return [{ title: "Order cancelled", detail: order.paymentStatus === "paid" ? "Any charge is refunded to your card." : "Nothing was charged.", state: "done" }];
  const at = ["awaiting_payment", "server_check", "new", "cooking", "ready", "served"].indexOf(order.status);
  const paid = order.paymentStatus === "paid";
  return [
    order.paymentStatus === "pay_at_table"
      ? { title: "Pay at the table", detail: "A server will bring the bill.", state: "done" }
      : { title: paid ? `Paid ${money(order.totalCents)}` : "Waiting for payment", detail: paid ? (order.refundedCents ? `${money(order.refundedCents)} refunded` : "Receipt from Stripe") : "Finish paying to send it to the kitchen", state: paid ? "done" : "now" },
    { title: "Kitchen has your ticket", detail: allergyLine, state: at >= 1 ? "done" : "later" },
    pending.length
      ? { title: `Server confirming ${pending.join(" and ")}`, detail: "They’ll stop by your table before it’s cooked.", state: "now" }
      : removed.length
        ? { title: `${removed.join(" and ")} taken off`, detail: "A server couldn’t confirm it was safe for you.", state: "done" }
        : { title: "No server check needed", detail: "Nothing on your order is marked “may contain” for your allergies.", state: at >= 1 ? "done" : "later" },
    { title: order.status === "ready" ? "Ready, on its way" : order.status === "served" ? "Served" : "Cooking", detail: order.status === "cooking" ? "We’ll update this when it’s on the way." : "", state: at >= 5 ? "done" : at >= 3 ? "now" : "later" },
  ];
}

export function allergyTicketText(list: readonly Allergen[]) {
  return list.length ? `ALLERGY: ${list.join(", ").toUpperCase()}` : "No allergies listed";
}
