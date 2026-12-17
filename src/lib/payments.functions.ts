import { createServerFn } from "@tanstack/react-start";
import { getRequestUrl } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireRole } from "./staff-access";

const uuid = z.string().uuid();
const unavailable = { ok: false as const, error: "Card payments aren’t available right now. Your order is saved: ask a server to pay at the table." };

function siteOrigin() {
  return process.env["PUBLIC_SITE_URL"]?.replace(/\/$/, "") || new URL(getRequestUrl()).origin;
}

// Starts Stripe Checkout for a guest's order. Prices come from the order the database priced;
// the restaurant's own Stripe account receives the money (Connect destination charge).
export const startCardPayment = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ code: z.string().max(20), orderId: uuid, guestToken: uuid }).parse(data))
  .handler(async ({ data }) => {
    const { stripe, stripeConfigured } = await import("./stripe.server");
    if (!stripeConfigured()) return unavailable;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order } = await supabaseAdmin.from("orders").select("*").eq("id", data.orderId).eq("guest_token", data.guestToken).maybeSingle();
    const { data: table } = order ? await supabaseAdmin.from("restaurant_tables").select("code, label").eq("id", order.table_id).single() : { data: null };
    if (!order || !table || table.code !== data.code.toLowerCase()) return { ok: false as const, error: "That order wasn’t found for this table." };
    if (order.status !== "awaiting_payment" || order.payment_status !== "unpaid") return { ok: false as const, error: "This order doesn’t need paying." };
    const { data: r } = await supabaseAdmin.from("restaurants").select("name, stripe_account_id, payments_ready, is_demo").eq("id", order.restaurant_id).single();
    if (!r || !r.payments_ready || !r.stripe_account_id || r.is_demo) return unavailable;
    const { data: items } = await supabaseAdmin.from("order_items").select("name, qty, unit_price_cents").eq("order_id", order.id);
    const back = `${siteOrigin()}/t/${table.code}`;
    const extra = (name: string, cents: number) => cents > 0 ? [{ quantity: 1, price_data: { currency: "usd", unit_amount: cents, product_data: { name } } }] : [];
    try {
      const session = await stripe<{ id: string; url: string }>("POST", "checkout/sessions", {
        mode: "payment",
        success_url: `${back}?paid=1`,
        cancel_url: back,
        client_reference_id: order.id,
        metadata: { order_id: order.id },
        line_items: [
          ...(items ?? []).map((i) => ({ quantity: i.qty, price_data: { currency: "usd", unit_amount: i.unit_price_cents, product_data: { name: i.name } } })),
          ...extra("Sales tax", order.tax_cents),
          ...extra("Tip", order.tip_cents),
        ],
        payment_intent_data: {
          description: `${r.name} · Table ${table.label} · Order #${order.number}`,
          transfer_data: { destination: r.stripe_account_id },
          ...(platformFee(order.total_cents) ? { application_fee_amount: platformFee(order.total_cents) } : {}),
        },
      }, `checkout-${order.id}`);
      const attached = await supabaseAdmin.rpc("attach_checkout_session", { p_order_id: order.id, p_session_id: session.id });
      if (attached.error) return { ok: false as const, error: "This order is already being paid. Check “Your orders”." };
      return { ok: true as const, url: session.url };
    } catch (error) {
      console.error("Stripe checkout failed", error);
      return unavailable;
    }
  });

// Optional platform fee in basis points (SUBSAFE_PLATFORM_FEE_BPS=100 → 1%). Off by default.
function platformFee(totalCents: number) {
  const bps = Number(process.env["SUBSAFE_PLATFORM_FEE_BPS"] ?? 0);
  return Number.isFinite(bps) && bps > 0 ? Math.floor((totalCents * Math.min(bps, 1000)) / 10000) : 0;
}

// Sends a refund that the database queued when a server took a paid dish off an order.
export async function sendDueRefund(itemId: string) {
  const { stripe, stripeConfigured } = await import("./stripe.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: item } = await supabaseAdmin.from("order_items").select("id, order_id, refund_cents, refund_state").eq("id", itemId).maybeSingle();
  if (!item || item.refund_state !== "due" || !item.refund_cents) return true;
  const { data: order } = await supabaseAdmin.from("orders").select("stripe_payment_intent").eq("id", item.order_id).single();
  if (!stripeConfigured() || !order?.stripe_payment_intent) return false;
  try {
    const refund = await stripe<{ id: string }>("POST", "refunds", { payment_intent: order.stripe_payment_intent, amount: item.refund_cents, reverse_transfer: true, refund_application_fee: true }, `refund-${item.id}`);
    await supabaseAdmin.rpc("mark_refund_done", { p_item_id: item.id, p_refund_id: refund.id });
    return true;
  } catch (error) {
    console.error("Stripe refund failed", error);
    return false;
  }
}

export const retryRefund = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId: uuid, itemId: uuid }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId);
    const { data: item } = await context.supabase.from("order_items").select("id").eq("id", data.itemId).eq("restaurant_id", data.restaurantId).maybeSingle();
    if (!item) return { ok: false as const, error: "Dish not found." };
    return await sendDueRefund(item.id) ? { ok: true as const } : { ok: false as const, error: "The refund didn’t go through yet. Try again in a minute." };
  });

// Owners connect the restaurant's Stripe account (Stripe hosts the sign-up and bank details).
export const connectStripe = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId: uuid, slug: z.string().max(60) }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId, ["owner"]);
    const { stripe, stripeConfigured } = await import("./stripe.server");
    if (!stripeConfigured()) return { ok: false as const, error: "Card payments aren’t set up on this SubSafe site yet (missing STRIPE_SECRET_KEY)." };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: r } = await supabaseAdmin.from("restaurants").select("id, name, stripe_account_id, is_demo").eq("id", data.restaurantId).single();
    if (!r || r.is_demo) return { ok: false as const, error: "The demo restaurant can’t take real payments." };
    try {
      let account = r.stripe_account_id;
      if (!account) {
        const created = await stripe<{ id: string }>("POST", "accounts", {
          type: "express", business_profile: { name: r.name, mcc: "5812" },
          capabilities: { card_payments: { requested: true }, transfers: { requested: true } }, metadata: { restaurant_id: r.id },
        }, `account-${r.id}`);
        account = created.id;
        await supabaseAdmin.rpc("set_stripe_account", { p_restaurant_id: r.id, p_account_id: account, p_ready: false });
      }
      const back = `${siteOrigin()}/app/${data.slug}/tables`;
      const link = await stripe<{ url: string }>("POST", "account_links", { account, type: "account_onboarding", refresh_url: `${back}?stripe=retry`, return_url: `${back}?stripe=done` });
      return { ok: true as const, url: link.url };
    } catch (error) {
      console.error("Stripe connect failed", error);
      return { ok: false as const, error: "Stripe couldn’t be reached. Try again in a minute." };
    }
  });

export const refreshStripeStatus = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId: uuid }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId, ["owner", "manager"]);
    const { stripe, stripeConfigured } = await import("./stripe.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: r } = await supabaseAdmin.from("restaurants").select("stripe_account_id").eq("id", data.restaurantId).single();
    if (!stripeConfigured() || !r?.stripe_account_id) return { connected: false, ready: false };
    try {
      const account = await stripe<{ charges_enabled: boolean }>("GET", `accounts/${r.stripe_account_id}`);
      await supabaseAdmin.rpc("set_stripe_account", { p_restaurant_id: data.restaurantId, p_account_id: r.stripe_account_id, p_ready: account.charges_enabled });
      return { connected: true, ready: account.charges_enabled };
    } catch {
      return { connected: true, ready: false };
    }
  });

