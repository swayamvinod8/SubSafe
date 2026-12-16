import { createFileRoute, redirect } from "@tanstack/react-router";
import { demoSlug } from "@/lib/subsafe";

// Old demo links from the hackathon build: /kitchen, /kitchen/report and /kitchen/network.
export const Route = createFileRoute("/kitchen/")({
  beforeLoad: () => { throw redirect({ to: "/app/$slug/kitchen", params: { slug: demoSlug }, statusCode: 301 }); },
});
