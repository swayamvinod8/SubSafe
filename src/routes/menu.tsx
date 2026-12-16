import { createFileRoute, redirect } from "@tanstack/react-router";
import { demoSlug } from "@/lib/subsafe";

// Old demo link from the hackathon build.
export const Route = createFileRoute("/menu")({
  beforeLoad: () => { throw redirect({ to: "/r/$slug", params: { slug: demoSlug }, statusCode: 301 }); },
});
