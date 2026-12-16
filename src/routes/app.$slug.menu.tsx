import { createFileRoute } from "@tanstack/react-router";
import { Suspense } from "react";
import { BookOpen } from "lucide-react";
import { PageError, Shell, useRestaurant } from "@/components/subsafe-shell";
import { MenuSetup } from "@/components/menu-setup";
import { WorkspaceSkeleton } from "@/components/workspace-skeleton";
import { pageHead } from "@/lib/subsafe";

export const Route = createFileRoute("/app/$slug/menu")({
  head: () => pageHead("Menu setup", "Import or edit dishes, ingredients and their usual brands."),
  component: MenuPage,
  errorComponent: PageError,
});

function MenuPage() {
  const { canEdit, restaurant } = useRestaurant();
  return <Shell current="menu">
    <div className="page-heading"><div><div className="eyebrow">SET UP ONCE</div><h1>Menu setup</h1><p>Your dishes, the ingredients in each, and the brand you usually buy. SubSafe works out every dish’s allergens from these.</p></div><span className="page-label"><BookOpen size={15} />{restaurant.name}</span></div>
    {canEdit ? <Suspense fallback={<WorkspaceSkeleton label="Loading the menu" />}><MenuSetup /></Suspense>
      : <section className="signin-panel"><h2>Managers only</h2><p className="text-muted-foreground">{restaurant.is_demo ? "Menu editing is off in the demo. Create your own restaurant to set up a menu." : "Ask your restaurant’s owner or manager to change the menu."}</p></section>}
  </Shell>;
}
