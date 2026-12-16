import { createFileRoute } from "@tanstack/react-router";
import { Suspense } from "react";
import { ScanLine } from "lucide-react";
import { PageError, Shell, useRestaurant } from "@/components/subsafe-shell";
import { ReceivingWorkflow } from "@/components/receiving-workflow";
import { WorkspaceSkeleton } from "@/components/workspace-skeleton";
import { pageHead } from "@/lib/subsafe";

export const Route = createFileRoute("/app/$slug/dock")({
  head: () => pageHead("Receiving dock", "Check a substitute delivery against its label and update the guest menu."),
  component: Dock,
  errorComponent: PageError,
});

function Dock() {
  const { restaurant } = useRestaurant();
  return <Shell current="dock">
    <div className="page-heading"><div><div className="eyebrow">AT THE BACK DOOR</div><h1>Receiving dock</h1><p>Did a delivery come in a different brand? Check it here before it reaches the line.</p></div><span className="page-label"><ScanLine size={15} />{restaurant.name}</span></div>
    <Suspense fallback={<WorkspaceSkeleton label="Loading ingredients" />}><ReceivingWorkflow /></Suspense>
  </Shell>;
}
