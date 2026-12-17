import { createFileRoute } from "@tanstack/react-router";

// Stripe calls this after a guest pays (checkout.session.completed) and when a restaurant's
// Stripe account changes (account.updated, from the Connect webhook). Only signed events count.
export const Route = createFileRoute("/api/stripe/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { verifyWebhook } = await import("@/lib/stripe.server");
        const raw = await request.text();
        const signature = request.headers.get("stripe-signature");
        const secrets = [process.env["STRIPE_WEBHOOK_SECRET"], process.env["STRIPE_CONNECT_WEBHOOK_SECRET"]].filter((s): s is string => Boolean(s));
        if (!secrets.some((secret) => verifyWebhook(raw, signature, secret))) return new Response("Bad signature", { status: 400 });

        const event = JSON.parse(raw) as { type: string; data: { object: Record<string, unknown> } };
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const obj = event.data.object;
        if ((event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") && obj["payment_status"] === "paid") {
          const { error } = await supabaseAdmin.rpc("mark_order_paid", {
            p_session_id: String(obj["id"]), p_payment_intent: String(obj["payment_intent"] ?? ""), p_amount_cents: Number(obj["amount_total"]),
          });
          // A 500 makes Stripe retry later; an order mismatch is logged for a person to look at.
          if (error) { console.error("Could not mark order paid", error); return new Response("Not recorded", { status: 500 }); }
        }
        if (event.type === "account.updated" && typeof obj["id"] === "string") {
          const { data: r } = await supabaseAdmin.from("restaurants").select("id").eq("stripe_account_id", obj["id"]).maybeSingle();
          if (r) await supabaseAdmin.rpc("set_stripe_account", { p_restaurant_id: r.id, p_account_id: obj["id"], p_ready: obj["charges_enabled"] === true });
        }
        return Response.json({ received: true });
      },
    },
  },
});
