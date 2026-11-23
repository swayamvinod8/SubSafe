import { createContext, useContext, useState, type ReactNode } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  ShieldCheck,
  ScanLine,
  Utensils,
  LayoutDashboard,
  ArrowUpRight,
  LogOut,
  CircleCheck,
  LockKeyhole,
  House,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { hasStaffAccess } from '@/lib/staff-access';
import { withStaffDeadline } from '@/lib/staff-session';
import { DemoStaffButton } from '@/components/demo-staff-button';
import { useFeedbackToast } from './use-feedback-toast';

export const StaffContext = createContext<{ email: string | null; ready: boolean; error?: string }>({
  email: null,
  ready: false,
});
export const useStaff = () => useContext(StaffContext);
export function Shell({
  children,
  current,
  hideConnection = false,
}: {
  children: ReactNode;
  current: "home" | "dock" | "menu" | "kitchen";
  hideConnection?: boolean;
}) {
  const staff = useStaff();
  const queryClient = useQueryClient();
  const router = useRouter();
  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await router.navigate({ to: "/dock", replace: true });
  }
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <Link to="/" className="brand">
            <span className="brand-mark">
              <ShieldCheck size={25} />
            </span>
            <span>
              SubSafe<span className="brand-dot">.</span>
            </span>
          </Link>
          <nav aria-label="Main navigation">
            {(
              [
                { to: "/", key: "home", label: "Home", icon: House },
                { to: "/dock", key: "dock", label: "Receiving dock", icon: ScanLine },
                { to: "/menu", key: "menu", label: "Guest menu", icon: Utensils },
                { to: "/kitchen", key: "kitchen", label: "Kitchen", icon: LayoutDashboard },
              ] as const
            ).map((item) => (
              <Button key={item.key} variant="ghost" asChild>
                <Link
                  to={item.to}
                  activeOptions={item.to === "/" ? { exact: true } : { exact: false }}
                  className={current === item.key ? "nav-item selected" : "nav-item"}
                >
                  <item.icon />
                  <span>{item.label}</span>
                </Link>
              </Button>
            ))}
          </nav>
          <span className="demo-badge">DEMO WORKSPACE</span>
        </div>
      </header>
      <div className="workspace-bar">
        <div className="workspace-inner">
          <span>
            <span className="restaurant-monogram">M</span> Mesa Street Kitchen{" "}
            <span className="workspace-divider">/</span>
            <span className="text-muted-foreground"> Restaurant workspace</span>
          </span>
          {!hideConnection && <span className="connection">
            <span className="status-dot" />
            Cloud connected
          </span>}
        </div>
      </div>
      <main className="main-content">{children}</main>
      <footer className="app-footer">
        <div>
          <ShieldCheck size={16} /> SubSafe <span className="footer-divider">/</span> A little more
          certainty in every service.
        </div>
        <span>Fictional data · Not a food-safety guarantee</span>
      </footer>
      {staff.email && (
        <div className="staff-session">
          <span>
            <CircleCheck size={14} /> Staff signed in
          </span>
          <Button variant="ghost" size="sm" onClick={signOut}>
            <LogOut />
            Sign out
          </Button>
        </div>
      )}
    </div>
  );
}
export function AllergenTags({ values }: { values: string[] }) {
  return (
    <div className="allergen-tags">
      {values.length ? (
        values.map((a) => (
          <span className="allergen-tag" key={a}>
            {a}
          </span>
        ))
      ) : (
        <span className="no-allergens">No listed allergens</span>
      )}
    </div>
  );
}
export function StaffSignIn() {
  const staff = useStaff();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useFeedbackToast(error);
  return (
    <section className="signin-panel">
      <div className="section-icon">
        <LockKeyhole />
      </div>
      <h2>Staff access only</h2>
      <p className="text-muted-foreground">Sign in with your restaurant staff account.</p>
      {staff.error && <p role="alert" className="text-destructive">{staff.error}</p>}
      <DemoStaffButton />
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            const result = await supabase.auth.signInWithPassword({ email, password });
            if (result.error) setError("Sign-in failed. Check your staff email and password.");
            else if (!(await withStaffDeadline(() => hasStaffAccess(supabase)))) {
              await supabase.auth.signOut();
              setError('This account does not have approved staff access. Contact the restaurant owner.');
            }
          } catch {
            setError('Staff access could not be verified. Please try again.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <label htmlFor="staff-email">Email address</label>
        <input
          id="staff-email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <label htmlFor="staff-password">Password</label>
        <input
          id="staff-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" disabled={busy}>
          {busy ? "Signing in…" : "Sign in to workspace"}
          <ArrowUpRight />
        </Button>
      </form>
      <p className="signin-note">
        Accounts are provisioned by the restaurant owner. Public registration is closed.
      </p>
    </section>
  );
}
export function PageError() {
  const router = useRouter();
  return (
    <div className="signin-panel" role="alert">
      <h2>We couldn’t load these records</h2>
      <p>Check your connection and try again.</p>
      <Button onClick={() => router.invalidate()}>Try again</Button>
    </div>
  );
}
