import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

type StaffClient = Pick<SupabaseClient<Database>, 'rpc'>;
export type Role = 'owner' | 'manager' | 'staff' | 'demo';
export const editorRoles: Role[] = ['owner', 'manager'];
export const workerRoles: Role[] = ['owner', 'manager', 'staff', 'demo'];

// The database checks the signed-in caller's role in this restaurant, never user metadata.
export async function memberRole(client: StaffClient, restaurantId: string): Promise<Role | null> {
  const { data, error } = await client.rpc('member_role', { p_restaurant_id: restaurantId });
  return !error && typeof data === 'string' ? data as Role : null;
}

export async function requireRole(client: StaffClient, restaurantId: string, roles: Role[] = workerRoles): Promise<Role> {
  const role = await memberRole(client, restaurantId);
  if (!role || !roles.includes(role)) throw new Error('You do not have access to do this for this restaurant.');
  return role;
}

// Database errors raised on purpose (RAISE EXCEPTION) are written for people; anything else is not.
export function friendlyError(error: { code?: string; message?: string } | null | undefined, fallback: string) {
  if (error && (error.code === 'P0001' || error.code === '42501') && error.message) return error.message;
  return fallback;
}
