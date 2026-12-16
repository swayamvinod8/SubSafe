import { createFileRoute, redirect } from "@tanstack/react-router";
import { demoSlug } from "@/lib/subsafe";

// Old demo link from the hackathon build.
export const Route = createFileRoute("/dock")({
  beforeLoad: () => { throw redirect({ to: "/app/$slug/dock", params: { slug: demoSlug }, statusCode: 301 }); },
});
