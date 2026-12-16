import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';

// Runs once a day from Vercel Cron (see vercel.json): ends overdue swaps that added no
// allergens, and resets the public demo restaurants.
export const Route = createFileRoute('/api/cron/daily')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
        const [expiry, demo] = await Promise.all([supabaseAdmin.rpc('expire_due_swaps'), supabaseAdmin.rpc('reset_demo_restaurants')]);
        if (expiry.error || demo.error) {
          console.error('Daily job failed', expiry.error ?? demo.error);
          return Response.json({ ok: false }, { status: 500 });
        }
        return Response.json({ ok: true, swaps: expiry.data, demoIngredientsReset: demo.data });
      },
    },
  },
});
