import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

type StaffClient = Pick<SupabaseClient<Database>, 'rpc'>;

// The database checks the validated caller's protected role, never user metadata.
export async function hasStaffAccess(client: StaffClient): Promise<boolean> {
  const { data, error } = await client.rpc('has_staff_access');
  return !error && data === true;
}

export async function requireStaffAccess(client: StaffClient): Promise<void> {
  if (!(await hasStaffAccess(client))) throw new Error('Approved staff access required.');
}