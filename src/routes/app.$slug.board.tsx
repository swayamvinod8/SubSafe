import { createFileRoute } from "@tanstack/react-router";
import { Suspense } from "react";
import { PageError } from "@/components/subsafe-shell";
import { PreShiftBoard } from "@/components/pre-shift-board";
import { WorkspaceSkeleton } from "@/components/workspace-skeleton";
import { pageHead } from "@/lib/subsafe";

export const Route = createFileRoute("/app/$slug/board")({
  head: () => pageHead("Pre-shift board", "Today's swaps in large type for the kitchen screen."),
  component: Board,
  errorComponent: PageError,
});

function Board() {
  return <Suspense fallback={<div className="ss-board"><WorkspaceSkeleton label="Loading today's swaps" /></div>}><PreShiftBoard /></Suspense>;
}
