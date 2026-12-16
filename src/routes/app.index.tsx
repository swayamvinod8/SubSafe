import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Plus, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageError, roleLabel, Shell, StaffSignIn, useStaff } from "@/components/subsafe-shell";
import { WorkspaceSkeleton } from "@/components/workspace-skeleton";
import { myRestaurantsQuery, pageHead } from "@/lib/subsafe";

export const Route = createFileRoute("/app/")({
  head: () => pageHead("Your restaurants", "Open a restaurant's receiving dock, kitchen board and menu setup."),
  component: Restaurants,
  errorComponent: PageError,
});

function Restaurants() {
  const staff = useStaff();
  const { data, isPending, isError } = useQuery({ ...myRestaurantsQuery, enabled: Boolean(staff.email) });
  return <Shell>
    <div className="page-heading"><div><div className="eyebrow">YOUR WORKSPACE</div><h1>Your restaurants</h1><p>Pick a location to receive deliveries or brief the kitchen.</p></div></div>
    {!staff.ready ? <WorkspaceSkeleton label="Checking staff access" />
      : !staff.email ? <StaffSignIn />
      : isPending ? <WorkspaceSkeleton label="Loading your restaurants" />
      : isError ? <PageError />
      : <div className="ss-restaurant-list">
        {data.map(r => <Link key={r.id} to="/app/$slug/kitchen" params={{ slug: r.slug }} className="ss-restaurant-card">
          <span className="restaurant-monogram" aria-hidden="true">{r.name.slice(0, 1).toUpperCase()}</span>
          <span><strong>{r.name}</strong><small>{[r.city, roleLabel(r.role), r.is_demo ? "Demo" : ""].filter(Boolean).join(" · ")}</small></span>
          <ArrowRight aria-hidden="true" />
        </Link>)}
        {!data.length && <div className="ss-empty-card"><Store aria-hidden="true" /><h2>No restaurants yet</h2><p>Set up your restaurant, or ask your manager to invite {staff.email}.</p></div>}
        <Button asChild size="lg"><Link to="/onboarding"><Plus />Add a restaurant</Link></Button>
      </div>}
  </Shell>;
}
