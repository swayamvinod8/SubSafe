import { createFileRoute } from "@tanstack/react-router";
import { Suspense } from "react";
import { LayoutDashboard } from "lucide-react";
import { PageError, Shell } from "@/components/subsafe-shell";
import { KitchenDashboard } from "@/components/kitchen-dashboard";
import { WorkspaceSkeleton } from "@/components/workspace-skeleton";
import { pageHead } from "@/lib/subsafe";

export const Route = createFileRoute("/app/$slug/kitchen")({
  head: () => pageHead("Kitchen", "Today's ingredient swaps, the pre-shift briefing and the full swap history."),
  component: Kitchen,
  errorComponent: PageError,
});

function Kitchen() {
  return <Shell current="kitchen">
    <div className="page-heading"><div><div className="eyebrow">BEFORE THE FIRST ORDER</div><h1>Kitchen</h1><p>What changed today, who needs to know, and the record behind every swap.</p></div><span className="page-label"><LayoutDashboard size={15} />Staff only</span></div>
    <Suspense fallback={<WorkspaceSkeleton label="Loading kitchen records" />}><KitchenDashboard /></Suspense>
  </Shell>;
}
