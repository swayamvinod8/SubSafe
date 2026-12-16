import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell, StaffSignIn, useStaff } from "@/components/subsafe-shell";
import { WorkspaceSkeleton } from "@/components/workspace-skeleton";
import { createRestaurant } from "@/lib/restaurant.functions";
import { myRestaurantsQuery, pageHead } from "@/lib/subsafe";

export const Route = createFileRoute("/onboarding")({
  head: () => pageHead("Set up your restaurant", "Name your restaurant and get its guest menu link."),
  component: Onboarding,
});

function slugFromName(name: string) {
  return name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
}

function Onboarding() {
  const staff = useStaff();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useServerFn(createRestaurant);
  const mine = useQuery({ ...myRestaurantsQuery, enabled: Boolean(staff.email) });
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [city, setCity] = useState("");
  const [route, setRoute] = useState("");
  const [timezone, setTimezone] = useState("America/Phoenix");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { try { setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Phoenix"); } catch { /* keep default */ } }, []);
  if (!staff.ready) return <Shell><WorkspaceSkeleton label="Checking sign-in" /></Shell>;
  if (!staff.email) return <Shell><StaffSignIn title="Sign in to set up a restaurant" /></Shell>;
  const joined = (mine.data ?? []).filter(r => !r.is_demo);
  return <Shell>
    <section className="signin-panel ss-onboarding">
      <div className="section-icon"><Store /></div>
      <h2>Set up your restaurant</h2>
      <p className="text-muted-foreground">You can add dishes and ingredients next, or import them from a spreadsheet or a photo of your menu.</p>
      {joined.length > 0 && <p className="ss-note">You’re already on {joined.map(r => r.name).join(", ")}. <Link to="/app">Open your restaurants</Link></p>}
      <form onSubmit={async e => {
        e.preventDefault();
        setBusy(true); setError("");
        try {
          const result = await create({ data: { name, slug, city, distributorRoute: route, timezone } });
          if (!result.ok) { setError(result.error); return; }
          await queryClient.invalidateQueries({ queryKey: ["staff"] });
          await navigate({ to: "/app/$slug/menu", params: { slug: result.slug } });
        } catch { setError("Check the details and try again."); }
        finally { setBusy(false); }
      }}>
        <label htmlFor="r-name">Restaurant name</label>
        <input id="r-name" required maxLength={120} value={name} onChange={e => { setName(e.target.value); if (!slugEdited) setSlug(slugFromName(e.target.value)); }} />
        <label htmlFor="r-slug">Guest menu link</label>
        <div className="ss-slug-input"><span>/r/</span><input id="r-slug" required pattern="[a-z0-9][a-z0-9-]{1,46}[a-z0-9]" title="3–48 lowercase letters, numbers and dashes" value={slug} onChange={e => { setSlugEdited(true); setSlug(e.target.value.toLowerCase()); }} /></div>
        <label htmlFor="r-city">City</label>
        <input id="r-city" maxLength={80} value={city} onChange={e => setCity(e.target.value)} />
        <label htmlFor="r-route">Distributor route <span className="text-muted-foreground">(optional)</span></label>
        <input id="r-route" maxLength={80} placeholder="e.g. Sysco Phoenix" value={route} onChange={e => setRoute(e.target.value)} />
        <small className="text-muted-foreground">Restaurants on the same route get an alert when one of them receives a swap that adds allergens.</small>
        <label htmlFor="r-tz">Time zone</label>
        <input id="r-tz" maxLength={60} value={timezone} onChange={e => setTimezone(e.target.value)} />
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <Button type="submit" size="lg" disabled={busy}>{busy ? "Creating…" : "Create restaurant"}</Button>
      </form>
    </section>
  </Shell>;
}
