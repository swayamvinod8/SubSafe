import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { PageError, RestaurantContext, Shell, StaffSignIn, useStaff } from "@/components/subsafe-shell";
import { WorkspaceSkeleton } from "@/components/workspace-skeleton";
import { getRestaurant } from "@/lib/restaurant.functions";

// Every page under /app/<slug> runs inside this: it waits for sign-in, checks the caller is on
// this restaurant's team, and hands the restaurant and role to the page.
export const Route = createFileRoute("/app/$slug")({
  component: RestaurantLayout,
  errorComponent: PageError,
});

function RestaurantLayout() {
  const { slug } = Route.useParams();
  const staff = useStaff();
  const access = useQuery({
    queryKey: ["staff", "restaurant", slug, staff.userId],
    queryFn: () => getRestaurant({ data: { slug } }),
    enabled: Boolean(staff.email),
  });
  if (!staff.ready) return <Shell><WorkspaceSkeleton label="Checking staff access" /></Shell>;
  if (!staff.email) return <Shell><StaffSignIn /></Shell>;
  if (access.isPending) return <Shell><WorkspaceSkeleton label="Opening the restaurant" /></Shell>;
  if (access.isError) return <Shell><PageError /></Shell>;
  if (!access.data) return <Shell><section className="signin-panel">
    <h2>You’re not on this restaurant’s team</h2>
    <p className="text-muted-foreground">Ask its owner or manager to invite {staff.email}, or open one of your own restaurants.</p>
    <Button asChild><Link to="/app">Your restaurants</Link></Button>
  </section></Shell>;
  return <RestaurantContext.Provider value={{ restaurant: access.data.restaurant, role: access.data.role }}>
    <Outlet />
  </RestaurantContext.Provider>;
}
