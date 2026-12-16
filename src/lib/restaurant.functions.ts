import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { editorRoles, friendlyError, memberRole, requireRole, type Role } from './staff-access';

export const slugSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/, 'Use 3–48 lowercase letters, numbers and dashes');
const restaurantId = z.string().uuid();

export type MyRestaurant = { id: string; slug: string; name: string; city: string; is_demo: boolean; role: Role };

// Joins any restaurant that invited this email, then lists the caller's restaurants.
export const getMyRestaurants = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await context.supabase.rpc('accept_my_invites');
  const members = await context.supabase.from('restaurant_members').select('restaurant_id, role').eq('user_id', context.userId);
  if (members.error) throw new Error('Your restaurants could not be loaded.');
  if (!members.data.length) return [] as MyRestaurant[];
  const restaurants = await context.supabase.from('restaurants').select('id, slug, name, city, is_demo').in('id', members.data.map(m => m.restaurant_id)).order('name');
  if (restaurants.error) throw new Error('Your restaurants could not be loaded.');
  return restaurants.data.map(r => ({ ...r, role: members.data.find(m => m.restaurant_id === r.id)!.role as Role }));
});

export const getRestaurant = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ slug: z.string().max(60) }).parse(data))
  .handler(async ({ context, data }) => {
    const { data: restaurant, error } = await context.supabase.from('restaurants').select('*').eq('slug', data.slug).maybeSingle();
    if (error) throw new Error('This restaurant could not be loaded.');
    const role = restaurant ? await memberRole(context.supabase, restaurant.id) : null;
    if (!restaurant || !role) return null;
    return { restaurant, role };
  });

export const createRestaurant = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    name: z.string().trim().min(1).max(120), slug: slugSchema, city: z.string().trim().max(80), distributorRoute: z.string().trim().max(80), timezone: z.string().max(60),
  }).parse(data))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc('create_restaurant', { p_name: data.name, p_slug: data.slug, p_city: data.city, p_distributor_route: data.distributorRoute, p_timezone: data.timezone });
    return error ? { ok: false as const, error: friendlyError(error, 'The restaurant could not be created. Please try again.') } : { ok: true as const, slug: data.slug };
  });

export const updateRestaurant = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    restaurantId, name: z.string().trim().min(1).max(120), city: z.string().trim().max(80), distributorRoute: z.string().trim().max(80), timezone: z.string().max(60),
  }).parse(data))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc('update_restaurant', { p_restaurant_id: data.restaurantId, p_name: data.name, p_city: data.city, p_distributor_route: data.distributorRoute, p_timezone: data.timezone });
    return error ? { ok: false as const, error: friendlyError(error, 'Settings could not be saved.') } : { ok: true as const };
  });

export const getTeam = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId, editorRoles);
    const [members, invites] = await Promise.all([
      context.supabase.from('restaurant_members').select('user_id, role, email, created_at').eq('restaurant_id', data.restaurantId).order('created_at'),
      context.supabase.from('restaurant_invites').select('id, email, role, created_at').eq('restaurant_id', data.restaurantId).is('accepted_at', null).order('created_at'),
    ]);
    if (members.error || invites.error) throw new Error('The team could not be loaded.');
    return { members: members.data, invites: invites.data, me: context.userId };
  });

export const inviteMember = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId, email: z.string().trim().toLowerCase().email().max(254), role: z.enum(['manager', 'staff']) }).parse(data))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc('invite_member', { p_restaurant_id: data.restaurantId, p_email: data.email, p_role: data.role });
    return error ? { ok: false as const, error: friendlyError(error, 'The invite could not be saved.') } : { ok: true as const };
  });

export const removeMember = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId, userId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc('remove_member', { p_restaurant_id: data.restaurantId, p_user_id: data.userId });
    return error ? { ok: false as const, error: friendlyError(error, 'That person could not be removed.') } : { ok: true as const };
  });

export const cancelInvite = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ inviteId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc('cancel_invite', { p_invite_id: data.inviteId });
    return error ? { ok: false as const, error: friendlyError(error, 'The invite could not be cancelled.') } : { ok: true as const };
  });
