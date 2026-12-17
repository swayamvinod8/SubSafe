import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering.
describe("App routing", () => {
  const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
  const leaf = (path: string) => router.matchRoutes(path).at(-1)?.routeId;
  it("matches every page instead of falling back to not found", () => {
    for (const path of ["/", "/demo", "/login", "/signup", "/onboarding", "/app", "/r/mesa-street-kitchen", "/app/mesa-street-kitchen/dock", "/app/mesa-street-kitchen/kitchen", "/app/mesa-street-kitchen/board", "/app/mesa-street-kitchen/menu", "/app/mesa-street-kitchen/team", "/app/mesa-street-kitchen/report", "/app/mesa-street-kitchen/network", "/app/mesa-street-kitchen/orders", "/app/mesa-street-kitchen/tables", "/t/mesakit001", "/me"]) {
      expect(leaf(path), path).not.toBe(rootRouteId);
    }
  });
  it("keeps the hackathon links working", () => {
    expect(leaf("/menu")).toBe("/menu");
    expect(leaf("/dock")).toBe("/dock");
    expect(leaf("/kitchen")).toBe("/kitchen/");
    expect(leaf("/kitchen/report")).toBe("/kitchen/$");
  });
  it("puts staff pages inside the restaurant access check", () => {
    expect(router.matchRoutes("/app/x/dock").map(m => m.routeId)).toContain("/app/$slug");
    expect(router.matchRoutes("/app/x/orders").map(m => m.routeId)).toContain("/app/$slug");
  });
});
