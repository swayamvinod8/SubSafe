import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { friendlyError, requireRole } from './staff-access';
import { knownProductSchema, libraryStatsSchema, recentProductLimit } from './product-library';

const restaurantId = z.string().uuid();

export const getProductLibrary = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId);
    const [recent, stats] = await Promise.all([
      context.supabase.rpc('recent_products', { p_restaurant_id: data.restaurantId, p_limit: recentProductLimit }),
      context.supabase.rpc('product_library_stats', { p_restaurant_id: data.restaurantId }),
    ]);
    if (recent.error || stats.error) throw new Error('The product library could not be loaded.');
    return { recent: z.array(knownProductSchema).parse(recent.data), stats: libraryStatsSchema.parse(stats.data) };
  });

export const pickKnownProduct = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId, productId: z.string().uuid(), eventId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId);
    const result = await context.supabase.rpc('pick_known_product', { p_restaurant_id: data.restaurantId, p_product_id: data.productId, p_event_id: data.eventId });
    if (result.error) return { ok: false as const, error: friendlyError(result.error, 'This product could not be loaded. Try again or scan its label.') };
    return { ok: true as const, product: knownProductSchema.parse(result.data) };
  });
