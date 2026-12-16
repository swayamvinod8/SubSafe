import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { friendlyError, requireRole } from './staff-access';

const restaurantId = z.string().uuid();

// Restaurants on this restaurant's delivery route, and the alerts sent along it.
export const getNetwork = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId);
    const self = await context.supabase.from('restaurants').select('id, name, city, distributor_route, is_demo').eq('id', data.restaurantId).single();
    if (self.error) throw new Error('Route records could not be loaded. Please retry.');
    const route = self.data.distributor_route;
    if (!route) return { route: '', restaurants: [self.data], alerts: [], acks: [] };
    const [restaurants, alerts] = await Promise.all([
      context.supabase.from('restaurants').select('id, name, city, distributor_route, is_demo').eq('distributor_route', route).eq('is_demo', self.data.is_demo).order('name'),
      context.supabase.from('network_alerts').select('*').eq('distributor_route', route).order('created_at', { ascending: false }).limit(50),
    ]);
    if (restaurants.error || alerts.error) throw new Error('Route records could not be loaded. Please retry.');
    const acks = alerts.data.length ? await context.supabase.from('network_alert_acks').select('*').in('alert_id', alerts.data.map(a => a.id)) : { data: [], error: null };
    if (acks.error) throw new Error('Route records could not be loaded. Please retry.');
    return { route, restaurants: restaurants.data, alerts: alerts.data, acks: acks.data };
  });

export const acknowledgeNetworkAlert = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ alertId: z.string().uuid(), restaurantId }).parse(input))
  .handler(async ({ context, data }) => {
    const result = await context.supabase.rpc('acknowledge_network_alert', { p_alert_id: data.alertId, p_restaurant_id: data.restaurantId });
    return result.error ? { ok: false as const, error: friendlyError(result.error, 'This alert could not be acknowledged. Refresh and try again.') } : { ok: true as const };
  });
