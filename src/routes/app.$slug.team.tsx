import { createFileRoute } from "@tanstack/react-router";
import { Suspense } from "react";
import { Users } from "lucide-react";
import { PageError, Shell, useRestaurant } from "@/components/subsafe-shell";
import { TeamPage } from "@/components/team-page";
import { WorkspaceSkeleton } from "@/components/workspace-skeleton";
import { pageHead } from "@/lib/subsafe";

export const Route = createFileRoute("/app/$slug/team")({
  head: () => pageHead("Team", "Invite managers and staff to your restaurant."),
  component: Team,
  errorComponent: PageError,
});

function Team() {
  const { canEdit } = useRestaurant();
  return <Shell current="team">
    <div className="page-heading"><div><div className="eyebrow">WHO CAN PUBLISH</div><h1>Team</h1><p>Staff can log swaps at the dock. Managers can also change the menu and invite people.</p></div><span className="page-label"><Users size={15} />Team</span></div>
    {canEdit ? <Suspense fallback={<WorkspaceSkeleton label="Loading the team" />}><TeamPage /></Suspense> : <section className="signin-panel"><h2>Managers only</h2><p className="text-muted-foreground">Ask your restaurant’s owner or manager to add people.</p></section>}
  </Shell>;
}
