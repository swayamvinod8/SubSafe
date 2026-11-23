import { createServerFn } from '@tanstack/react-start';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

// This intentionally public sign-in is limited to one pre-provisioned demo user.
// It never provisions accounts, grants roles, or accepts caller-supplied identity.
export const signInDemoStaff = createServerFn({ method: 'POST' }).handler(async () => {
  const url = process.env['SUPABASE_URL'];
  const key = process.env['SUPABASE_PUBLISHABLE_KEY'];
  const password = process.env['SUBSAFE_DEMO_STAFF_PASSWORD'];
  const failure = { ok: false as const, error: 'Demo staff sign-in is unavailable. Please try again or use your staff account.' };
  if (!url || !key || !password) return failure;
  const client = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (key.startsWith('sb_') && headers.get('Authorization') === `Bearer ${key}`) headers.delete('Authorization');
      headers.set('apikey', key);
      return fetch(input, { ...init, headers, signal: AbortSignal.timeout(4500) });
    } },
  });
  try {
    const { data, error } = await client.auth.signInWithPassword({ email: 'demo.staff@subsafe.demo', password });
    if (error || !data.session) return failure;
    const role = await client.rpc('has_staff_access');
    if (role.error || role.data !== true) return failure;
    return { ok: true as const, session: { access_token: data.session.access_token, refresh_token: data.session.refresh_token } };
  } catch { return failure; }
});