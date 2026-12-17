import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { allergyTicketText, cartCount, estimateTotals, getGuestToken, money, orderSteps, priceCents, readCart, setQty, tableStatusSchema, type GuestOrder } from "@/lib/dine-in";
import { encodeForm, verifyWebhook } from "@/lib/stripe.server";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const order = (over: Partial<GuestOrder> = {}): GuestOrder => ({
  id: id(1), number: 101, status: "new", paymentStatus: "pay_at_table", allergies: ["Sesame"],
  subtotalCents: 1600, taxCents: 130, tipCents: 288, totalCents: 2018, refundedCents: 0, tableLabel: "4", createdAt: "2026-12-17T18:00:00Z",
  items: [{ id: id(2), name: "Brioche Burger", qty: 1, unitPriceCents: 1600, checkStatus: "none", mayContain: [] }],
  ...over,
});

describe("Ordering from the table", () => {
  it("rounds tax and tip the same way as the database", () => {
    expect(estimateTotals(1600, 0.081, 18)).toEqual({ subtotal: 1600, tax: 130, tip: 288, total: 2018 });
    expect(estimateTotals(1999, 0.081, 0).tax).toBe(162);
    expect(priceCents(12.5)).toBe(1250);
    expect(priceCents(null)).toBeNull();
    expect(money(2018)).toBe("$20.18");
  });

  it("keeps the cart within limits and drops bad saved carts", () => {
    let cart = setQty({}, id(1), 3);
    cart = setQty(cart, id(2), 50);
    expect(cart[id(2)]).toBe(20);
    expect(cartCount(cart)).toBe(23);
    expect(setQty(cart, id(1), 0)[id(1)]).toBeUndefined();
    expect(readCart(JSON.stringify(cart))).toEqual(cart);
    expect(readCart("not json")).toEqual({});
    expect(readCart(JSON.stringify({ "not-a-uuid": 1 }))).toEqual({});
  });

  it("keeps one guest id per phone", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    const first = getGuestToken(storage);
    expect(getGuestToken(storage)).toBe(first);
    store.set("subsafe:guest-token", "tampered");
    expect(getGuestToken(storage)).not.toBe("tampered");
  });

  it("prints allergies in capitals on the ticket", () => {
    expect(allergyTicketText(["Sesame", "Tree Nuts"])).toBe("ALLERGY: SESAME, TREE NUTS");
    expect(allergyTicketText([])).toBe("No allergies listed");
  });

  it("tells the guest a server is checking a may-contain dish", () => {
    const steps = orderSteps(order({ status: "server_check", items: [{ id: id(2), name: "Teriyaki Bowl", qty: 1, unitPriceCents: 1400, checkStatus: "pending", mayContain: ["Sesame"] }] }));
    expect(steps.find((s) => s.state === "now")?.title).toBe("Server confirming Teriyaki Bowl");
    expect(steps[1]).toMatchObject({ title: "Kitchen has your ticket", detail: "Marked ALLERGY: SESAME", state: "done" });
  });

  it("shows a removed dish and a refund on a paid order", () => {
    const steps = orderSteps(order({ status: "cooking", paymentStatus: "paid", refundedCents: 1513,
      items: [{ id: id(2), name: "Teriyaki Bowl", qty: 1, unitPriceCents: 1400, checkStatus: "removed", mayContain: ["Sesame"] }] }));
    expect(steps[0]?.detail).toBe("$15.13 refunded");
    expect(steps[2]?.title).toBe("Teriyaki Bowl taken off");
    expect(steps[3]).toMatchObject({ title: "Cooking", state: "now" });
  });

  it("says nothing was charged when an unpaid order is cancelled", () => {
    expect(orderSteps(order({ status: "cancelled" }))).toEqual([{ title: "Order cancelled", detail: "Nothing was charged.", state: "done" }]);
  });

  it("reads the table status from the database", () => {
    expect(tableStatusSchema.parse({ orders: [], request: null })).toEqual({ orders: [], request: null });
    expect(() => tableStatusSchema.parse({ orders: [{ ...order(), allergies: ["Glitter"] }], request: null })).toThrow();
  });
});

describe("Stripe helpers", () => {
  it("encodes nested form fields the way Stripe expects", () => {
    expect(decodeURIComponent(encodeForm({ mode: "payment", line_items: [{ quantity: 2, price_data: { unit_amount: 500 } }], skip: undefined })))
      .toBe("mode=payment&line_items[0][quantity]=2&line_items[0][price_data][unit_amount]=500");
  });

  it("accepts only correctly signed, recent webhooks", () => {
    const secret = "whsec_test";
    const body = '{"type":"checkout.session.completed"}';
    const t = 1_800_000_000;
    const sig = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
    expect(verifyWebhook(body, `t=${t},v1=${sig}`, secret, t * 1000)).toBe(true);
    expect(verifyWebhook(body, `t=${t},v1=${sig}`, "whsec_other", t * 1000)).toBe(false);
    expect(verifyWebhook(body + " ", `t=${t},v1=${sig}`, secret, t * 1000)).toBe(false);
    expect(verifyWebhook(body, `t=${t},v1=${sig}`, secret, (t + 600) * 1000)).toBe(false);
    expect(verifyWebhook(body, null, secret, t * 1000)).toBe(false);
  });
});
