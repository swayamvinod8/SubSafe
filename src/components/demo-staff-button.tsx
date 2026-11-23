import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { FlaskConical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { signInDemoStaff } from '@/lib/demo-staff.functions';
import { withStaffDeadline } from '@/lib/staff-session';
import { useFeedbackToast } from './use-feedback-toast';

export function DemoStaffButton() {
  const signIn = useServerFn(signInDemoStaff);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useFeedbackToast(error);
  return <div className="mt-3 min-w-0">
    <Button variant="outline" disabled={busy} onClick={async () => {
      setBusy(true); setError('');
      try {
        const result = await withStaffDeadline(() => signIn());
        if (!result.ok) { setError(result.error); return; }
        const session = await withStaffDeadline(() => supabase.auth.setSession(result.session));
        if (session.error) setError('Demo sign-in failed. Please try again.');
      } catch { setError('Demo sign-in could not be confirmed. Please try again.'); }
      finally { setBusy(false); }
    }}><FlaskConical />{busy ? 'Signing in…' : 'Try as demo staff'}</Button>
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
  </div>;
}