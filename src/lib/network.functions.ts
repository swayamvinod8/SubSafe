import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { requireStaffAccess } from './staff-access';

export const getNetwork = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await requireStaffAccess(context.supabase);
  const [locations, alerts] = await Promise.all([
    context.supabase.from('locations').select('*').order('is_live', { ascending: false }).order('city'),
    context.supabase.from('network_alerts').select('*').order('created_at', { ascending: false }),
  ]);
  if (locations.error || alerts.error) throw new Error('Chain records could not be loaded. Please retry.');
  return { locations: locations.data, alerts: alerts.data };
});
export const acknowledgeNetworkAlert = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ alertId: z.string().uuid(), locationId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    await requireStaffAccess(context.supabase);
    const result = await context.supabase.rpc('acknowledge_network_alert', { p_alert_id: data.alertId, p_location_id: data.locationId });
    return result.error ? { ok: false as const, error: 'This alert could not be acknowledged. Refresh and try again.' } : { ok: true as const };
  });