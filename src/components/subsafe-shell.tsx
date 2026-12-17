import { createContext, useContext, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, ScanLine, ReceiptText, QrCode, Utensils, LayoutDashboard, LogOut, LockKeyhole, Monitor, BookOpen, Users, ChevronDown, FlaskConical, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { myRestaurantsQuery } from "@/lib/subsafe";
import type { Role } from "@/lib/staff-access";
import { useFeedbackToast } from './use-feedback-toast';

export const StaffContext = createContext<{ email: string | null; userId: string | null; ready: boolean; error?: string }>({
  email: null,
  userId: null,
  ready: false,
});
export const useStaff = () => useContext(StaffContext);

export type RestaurantInfo = { id: string; slug: string; name: string; city: string; distributor_route: string; timezone: string; is_demo: boolean };
export const RestaurantContext = createContext<{ restaurant: RestaurantInfo; role: Role } | null>(null);
export function useRestaurant() {
  const value = useContext(RestaurantContext);
  if (!value) throw new Error("useRestaurant must be used inside a restaurant page");
  return { ...value, canEdit: value.role === "owner" || value.role === "manager" };
}

export async function signOutEverywhere(queryClient: ReturnType<typeof useQueryClient>) {
  await queryClient.cancelQueries();
  queryClient.removeQueries({ queryKey: ["staff"] });
  await supabase.auth.signOut();
}

type Section = "orders" | "dock" | "kitchen" | "board" | "menu" | "tables" | "team";
export function Shell({ children, current }: { children: ReactNode; current?: Section }) {
  const context = useContext(RestaurantContext);
  const staff = useStaff();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const restaurant = context?.restaurant;
  const canEdit = context?.role === "owner" || context?.role === "manager";
  const items = restaurant ? ([
    { key: "orders", to: "/app/$slug/orders", label: "Orders", icon: ReceiptText, show: true },
    { key: "dock", to: "/app/$slug/dock", label: "Receiving", icon: ScanLine, show: true },
    { key: "kitchen", to: "/app/$slug/kitchen", label: "Kitchen", icon: LayoutDashboard, show: true },
    { key: "board", to: "/app/$slug/board", label: "Pre-shift board", icon: Monitor, show: true },
    { key: "menu", to: "/app/$slug/menu", label: "Menu setup", icon: BookOpen, show: canEdit },
    { key: "tables", to: "/app/$slug/tables", label: "Tables & QR", icon: QrCode, show: true },
    { key: "team", to: "/app/$slug/team", label: "Team", icon: Users, show: canEdit },
  ] as const).filter(item => item.show) : [];
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <Link to="/" className="brand" aria-label="SubSafe home">
            <span className="brand-mark"><ShieldCheck size={25} /></span>
            <span>SubSafe<span className="brand-dot">.</span></span>
          </Link>
          {restaurant && <nav aria-label="Main navigation">
            {items.map((item) => (
              <Button key={item.key} variant="ghost" asChild>
                <Link to={item.to} params={{ slug: restaurant.slug }} className={current === item.key ? "nav-item selected" : "nav-item"} aria-current={current === item.key ? "page" : undefined}>
                  <item.icon />
                  <span>{item.label}</span>
                </Link>
              </Button>
            ))}
            <Button variant="ghost" asChild>
              <a href={`/r/${restaurant.slug}`} target="_blank" rel="noreferrer" className="nav-item"><Utensils /><span>Guest menu</span></a>
            </Button>
          </nav>}
          {staff.email && <RestaurantSwitcher current={restaurant?.slug} onSignOut={async () => { await signOutEverywhere(queryClient); await navigate({ to: "/login" }); }} />}
        </div>
      </header>
      {restaurant?.is_demo && <div className="ss-demo-banner" role="note">
        <FlaskConical size={16} aria-hidden="true" />
        <span><strong>Demo restaurant.</strong> Fictional data, shared with other visitors and reset every night. Photo reading and menu editing are off here.</span>
        <span className="ss-demo-banner-links"><Link to="/demo">Demo guide</Link><Link to="/signup">Set up your own restaurant</Link></span>
      </div>}
      {restaurant && <div className="workspace-bar">
        <div className="workspace-inner">
          <span>
            <span className="restaurant-monogram" aria-hidden="true">{restaurant.name.slice(0, 1).toUpperCase()}</span> {restaurant.name}
            {restaurant.city && <><span className="workspace-divider">/</span><span className="text-muted-foreground"> {restaurant.city}</span></>}
          </span>
          {context?.role && <span className="ss-role-tag">{roleLabel(context.role)}</span>}
        </div>
      </div>}
      <main className="main-content">{children}</main>
      <footer className="app-footer">
        <div><ShieldCheck size={16} /> SubSafe <span className="footer-divider">/</span> A little more certainty in every service.</div>
        <span>Staff must check every label. Not a food-safety guarantee.</span>
      </footer>
    </div>
  );
}

export function roleLabel(role: Role) {
  return role === "owner" ? "Owner" : role === "manager" ? "Manager" : role === "staff" ? "Staff" : "Demo staff";
}

function RestaurantSwitcher({ current, onSignOut }: { current?: string | undefined; onSignOut: () => Promise<void> }) {
  const staff = useStaff();
  const { data } = useQuery({ ...myRestaurantsQuery, enabled: Boolean(staff.email) });
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="outline" className="ss-account-button"><span className="ss-account-email">{staff.email}</span><ChevronDown /></Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-64">
      <DropdownMenuLabel>Your restaurants</DropdownMenuLabel>
      {(data ?? []).map(r => <DropdownMenuItem key={r.id} asChild disabled={r.slug === current}>
        <Link to="/app/$slug/kitchen" params={{ slug: r.slug }}>{r.name}{r.is_demo ? " (demo)" : ""}</Link>
      </DropdownMenuItem>)}
      <DropdownMenuItem asChild><Link to="/onboarding"><Plus />Add a restaurant</Link></DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => { void onSignOut(); }}><LogOut />Sign out</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}

export function AllergenTags({ values, empty = "No listed allergens" }: { values: string[]; empty?: string }) {
  return (
    <div className="allergen-tags">
      {values.length ? values.map((a) => <span className="allergen-tag" key={a}>{a}</span>) : <span className="no-allergens">{empty}</span>}
    </div>
  );
}

export function StaffSignIn({ title = "Staff access only", note = "Sign in with your restaurant account." }: { title?: string; note?: string }) {
  const staff = useStaff();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useFeedbackToast(error);
  return (
    <section className="signin-panel">
      <div className="section-icon"><LockKeyhole /></div>
      <h2>{title}</h2>
      <p className="text-muted-foreground">{note}</p>
      {staff.error && <p role="alert" className="text-destructive">{staff.error}</p>}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            const result = await supabase.auth.signInWithPassword({ email, password });
            if (result.error) setError(result.error.message.includes("confirm") ? "Confirm your email first. Check your inbox for the link." : "Sign-in failed. Check your email and password.");
            else await router.invalidate();
          } catch {
            setError("Sign-in could not be completed. Please try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label htmlFor="staff-email">Email address</label>
        <input id="staff-email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="staff-password">Password</label>
        <input id="staff-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <Button type="submit" size="lg" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
      </form>
      <p className="signin-note">New restaurant? <Link to="/signup">Create an account</Link>. Staff join when their manager invites their email.</p>
      <p className="signin-note">Just looking? <Link to="/demo">Try the live demo</Link>.</p>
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
