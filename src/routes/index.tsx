import { createFileRoute, redirect } from "@tanstack/react-router";
import { pageHead } from "@/lib/subsafe";
export const Route = createFileRoute("/")({
  head: () => pageHead("SubSafe receiving workspace", "Open Mesa Street Kitchen’s fictional receiving and allergen workspace."),
  beforeLoad: () => {
    throw redirect({ to: "/dock" });
  },
});
