import { createFileRoute } from "@tanstack/react-router";
import { Suspense } from "react";
import { LockKeyhole } from "lucide-react";
import { Shell, StaffSignIn, useStaff, PageError } from "@/components/subsafe-shell";
import { KitchenDashboard } from "@/components/kitchen-dashboard";
import { pageHead } from "@/lib/subsafe";
import { WorkspaceSkeleton } from '@/components/workspace-skeleton';

export const Route = createFileRoute("/kitchen")({
  head: () => pageHead("Kitchen shift dashboard", "Staff-only active substitution briefing, label scan audit history, and guest menu QR for Mesa Street Kitchen."),
  component: Kitchen,
  errorComponent: PageError,
  notFoundComponent: PageError,
});
function Kitchen() {
  const staff = useStaff();
  return <Shell current="kitchen" hideConnection>
    <div className="page-heading"><div><div className="eyebrow">BEFORE THE FIRST ORDER</div><h1>Kitchen dashboard</h1><p>Current ingredient updates and the record behind every swap.</p></div><span className="page-label"><LockKeyhole size={15} />Staff workspace</span></div>
    {!staff.ready ? <WorkspaceSkeleton label="Checking staff access" /> : !staff.email ? <StaffSignIn /> : <Suspense fallback={<WorkspaceSkeleton label="Loading kitchen records" />}><KitchenDashboard /></Suspense>}
  </Shell>;
}
