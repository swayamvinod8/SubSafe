import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { requireStaffAccess } from './staff-access';
import { knownProductSchema, libraryStatsSchema, recentProductLimit } from './product-library';

export const getProductLibrary = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth]).handler(async ({ context }) => {
    await requireStaffAccess(context.supabase);
    const [recent, stats] = await Promise.all([
      context.supabase.from('known_products').select('*').order('last_seen_at', { ascending: false }).order('id').limit(recentProductLimit),
      context.supabase.rpc('product_library_stats'),
    ]);
    if (recent.error || stats.error) throw new Error('The product library could not be loaded.');
    return { recent: z.array(knownProductSchema).parse(recent.data), stats: libraryStatsSchema.parse(stats.data) };
  });

export const pickKnownProduct = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ productId: z.string().uuid(), eventId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    await requireStaffAccess(context.supabase);
    const result = await context.supabase.rpc('pick_known_product', { p_product_id: data.productId, p_event_id: data.eventId });
    if (result.error) return { ok: false as const, error: 'This substitute could not be loaded. Try again or scan its label.' };
    return { ok: true as const, product: knownProductSchema.parse(result.data) };
  });