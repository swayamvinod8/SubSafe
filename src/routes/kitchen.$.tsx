import { createFileRoute, redirect } from "@tanstack/react-router";
import { demoSlug } from "@/lib/subsafe";

export const Route = createFileRoute("/kitchen/$")({
  beforeLoad: ({ params }) => {
    const page = params._splat === "report" ? "/app/$slug/report" : params._splat === "network" ? "/app/$slug/network" : "/app/$slug/kitchen";
    throw redirect({ to: page, params: { slug: demoSlug }, statusCode: 301 });
  },
});
