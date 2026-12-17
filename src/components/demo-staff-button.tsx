import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useNavigate } from '@tanstack/react-router';
import { FlaskConical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { signInDemoStaff } from '@/lib/demo-staff.functions';
import { withStaffDeadline } from '@/lib/staff-session';
import { demoSlug } from '@/lib/subsafe';
import { useFeedbackToast } from './use-feedback-toast';

// Signs in the sandboxed demo account and opens a demo staff page (the receiving dock by default).
export function DemoStaffButton({ label = 'Try the demo', variant = 'outline', to = 'dock' }: { label?: string; variant?: 'outline' | 'default'; to?: 'dock' | 'orders' }) {
  const signIn = useServerFn(signInDemoStaff);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useFeedbackToast(error);
  return <div className="min-w-0">
    <Button variant={variant} disabled={busy} onClick={async () => {
      setBusy(true); setError('');
      try {
        const result = await withStaffDeadline(() => signIn());
        if (!result.ok) { setError(result.error); return; }
        const session = await withStaffDeadline(() => supabase.auth.setSession(result.session));
        if (session.error) { setError('Demo sign-in failed. Please try again.'); return; }
        await navigate({ to: to === 'orders' ? '/app/$slug/orders' : '/app/$slug/dock', params: { slug: demoSlug } });
      } catch { setError('Demo sign-in could not be confirmed. Please try again.'); }
      finally { setBusy(false); }
    }}><FlaskConical />{busy ? 'Opening the demo…' : label}</Button>
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
  </div>;
}
