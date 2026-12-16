import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/app/$slug/")({
  beforeLoad: ({ params }) => { throw redirect({ to: "/app/$slug/kitchen", params }); },
});
