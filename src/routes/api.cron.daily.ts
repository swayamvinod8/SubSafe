import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';

// Runs once a day from Vercel Cron (see vercel.json): ends overdue swaps that added no
// allergens, cancels card orders that were never paid, retries refunds Stripe didn't take,
// and resets the public demo restaurants.
export const Route = createFileRoute('/api/cron/daily')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
        const [expiry, unpaid, demo] = await Promise.all([supabaseAdmin.rpc('expire_due_swaps'), supabaseAdmin.rpc('expire_unpaid_orders'), supabaseAdmin.rpc('reset_demo_restaurants')]);
        if (expiry.error || unpaid.error || demo.error) {
          console.error('Daily job failed', expiry.error ?? unpaid.error ?? demo.error);
          return Response.json({ ok: false }, { status: 500 });
        }
        const { data: due } = await supabaseAdmin.from('order_items').select('id').eq('refund_state', 'due').limit(50);
        const { sendDueRefund } = await import('@/lib/payments.functions');
        let refunds = 0;
        for (const item of due ?? []) if (await sendDueRefund(item.id)) refunds += 1;
        return Response.json({ ok: true, swaps: expiry.data, unpaidOrdersCancelled: unpaid.data, refundsSent: refunds, demoIngredientsReset: demo.data });
      },
    },
  },
});
