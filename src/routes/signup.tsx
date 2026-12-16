import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useState } from "react";
import { MailCheck, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell, useStaff } from "@/components/subsafe-shell";
import { WorkspaceSkeleton } from "@/components/workspace-skeleton";
import { supabase } from "@/integrations/supabase/client";
import { pageHead } from "@/lib/subsafe";

export const Route = createFileRoute("/signup")({
  head: () => pageHead("Create an account", "Create a SubSafe account for your restaurant."),
  component: Signup,
});

function Signup() {
  const staff = useStaff();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!staff.ready) return <Shell><WorkspaceSkeleton label="Checking sign-in" /></Shell>;
  if (staff.email) return <Navigate to="/onboarding" />;
  return <Shell>
    <section className="signin-panel">
      <div className="section-icon">{sent ? <MailCheck /> : <Store />}</div>
      {sent ? <>
        <h2>Check your email</h2>
        <p className="text-muted-foreground">We sent a confirmation link to {email}. Open it on this device to set up your restaurant.</p>
      </> : <>
        <h2>Create your account</h2>
        <p className="text-muted-foreground">Joining a team? Sign up with the email your manager invited and you’ll be added automatically.</p>
        <form onSubmit={async e => {
          e.preventDefault();
          setBusy(true); setError("");
          try {
            const result = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${window.location.origin}/onboarding` } });
            if (result.error) setError(result.error.message.includes("registered") ? "That email already has an account. Sign in instead." : "The account could not be created. Check the details and try again.");
            else if (!result.data.session) setSent(true);
          } catch { setError("The account could not be created. Please try again."); }
          finally { setBusy(false); }
        }}>
          <label htmlFor="signup-email">Email address</label>
          <input id="signup-email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
          <label htmlFor="signup-password">Password</label>
          <input id="signup-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={e => setPassword(e.target.value)} />
          <small className="text-muted-foreground">At least 8 characters.</small>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <Button type="submit" size="lg" disabled={busy}>{busy ? "Creating account…" : "Create account"}</Button>
        </form>
      </>}
      <p className="signin-note">Already have an account? <Link to="/login">Sign in</Link></p>
    </section>
  </Shell>;
}
