import { createServerFn } from '@tanstack/react-start';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

// Signs in the shared demo account. That account only has the "demo" role in the demo
// restaurants: it can publish fixed samples and saved products, never its own text, photos,
// AI readings, menu edits or invites, and the demo is reset every night.
export const signInDemoStaff = createServerFn({ method: 'POST' }).handler(async () => {
  const url = process.env['SUPABASE_URL'];
  const key = process.env['SUPABASE_PUBLISHABLE_KEY'];
  const email = process.env['SUBSAFE_DEMO_STAFF_EMAIL'] || 'demo.staff@subsafe.demo';
  const password = process.env['SUBSAFE_DEMO_STAFF_PASSWORD'];
  const failure = { ok: false as const, error: 'The demo is unavailable right now. Please try again later.' };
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
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error || !data.session) return failure;
    return { ok: true as const, session: { access_token: data.session.access_token, refresh_token: data.session.refresh_token } };
  } catch { return failure; }
});
