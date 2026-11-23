import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Suspense } from "react";
import {
  ScanLine,
  PackageCheck,
  ArrowRight,
  ShieldCheck,
  Info,
  LockKeyhole,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell, AllergenTags, useStaff, PageError, StaffSignIn } from "@/components/subsafe-shell";
import { DemoStaffButton } from '@/components/demo-staff-button';
import { menuQuery, inventoryQuery, pageHead, affectedDishCount } from "@/lib/subsafe";
import { ReceivingWorkflow } from "@/components/receiving-workflow";
import { WorkspaceSkeleton } from '@/components/workspace-skeleton';

export const Route = createFileRoute("/dock")({
  head: () =>
    pageHead(
      "Receiving dock",
      "Mesa Street Kitchen receiving workspace and ingredient allergen inventory.",
    ),
  loader: ({ context }) => context.queryClient.ensureQueryData(menuQuery),
  component: Dock,
  pendingComponent: WorkspaceSkeleton,
  errorComponent: PageError,
  notFoundComponent: PageError,
});
function Dock() {
  const { data: menu } = useSuspenseQuery(menuQuery);
  const staff = useStaff();
  return (
    <Shell current="dock">
      <div className="page-heading">
        <div>
          <div className="eyebrow">RECEIVE WITH CONFIDENCE</div>
          <h1>Receiving dock</h1>
          <p>Know what’s changed before it reaches the kitchen.</p>
        </div>
        <span className="page-label">
          <ScanLine size={15} /> Receiving workspace
        </span>
      </div>
      <div className="summary-grid">
        <div className="summary-item">
          <span className="stat-icon">
            <UtensilIcon />
          </span>
          <div>
            <span className="stat-label">Connected menu items</span>
            <strong>
              {menu.length}
              <small> dishes on the menu</small>
            </strong>
          </div>
        </div>
        <div className="summary-item">
          <span className="stat-icon safe">
            <ShieldCheck />
          </span>
          <div>
            <span className="stat-label">Menu status</span>
            <strong className="stat-word">
              {menu.some((m) => m.has_substitution) ? "Updated" : "Original recipes"}
              <small> Current ingredient records</small>
            </strong>
          </div>
        </div>
        <div className="summary-item">
          <span className="stat-icon amber">
            <PackageCheck />
          </span>
          <div>
            <span className="stat-label">Workspace</span>
            <strong className="stat-word">
              Demo ready<small> Fictional restaurant data</small>
            </strong>
          </div>
        </div>
      </div>
      <div className="dock-layout">
        <section className="receiving-section">
          {staff.ready && staff.email ? (
            <Suspense fallback={<WorkspaceSkeleton label="Loading receiving inventory" />}>
              <ReceivingWorkflow />
            </Suspense>
          ) : staff.error ? <StaffSignIn /> : (
            <>
              <div className="section-heading">
                <div>
                  <span className="step-number">01</span>
                  <h2>Check an incoming ingredient</h2>
                </div>
                <span className="subtle-badge">STAFF ONLY</span>
              </div>
              <div className="scanner-placeholder">
                <div className="scan-graphic">
                  <ScanLine size={48} />
                  <span className="scan-corner tl" />
                  <span className="scan-corner tr" />
                  <span className="scan-corner bl" />
                  <span className="scan-corner br" />
                </div>
                <h3>A safer swap starts here.</h3>
                <p>Sign in to scan labels and review ingredient substitutions.</p>
                <Button size="lg" asChild>
                  <Link to="/kitchen">
                    <LockKeyhole />
                    Staff sign in
                  </Link>
                </Button>
                <DemoStaffButton />
                <span className="scanner-note">
                  <LockKeyhole size={13} /> Label photos and publishing are restricted to staff
                </span>
              </div>
              <div className="notice">
                <Info size={19} />
                <div>
                  <strong>
                    {menu.some((m) => m.has_substitution)
                      ? "Ingredient substitutions are active"
                      : "Original recipe records"}
                  </strong>
                  <p>
                    The guest menu reflects the current ingredient records. Always verify labels
                    with staff.
                  </p>
                </div>
              </div>
            </>
          )}
        </section>
        <aside className="dock-aside">
          <div className="eyebrow">THE MENU CONNECTION</div>
          <h2>
            One ingredient.
            <br />
            Every affected dish.
          </h2>
          <p>
            Ingredient changes can travel further than you think. The guest menu reflects the
            current recipe records.
          </p>
          <div className="connection-preview">
            <span className="mini-icon">
              <PackageCheck />
            </span>
            <div>
              <strong>House Teriyaki Glaze</strong>
              <span>Linked through restaurant recipes</span>
            </div>
          </div>
          <div className="recipe-line" />
          <div className="dish-preview">
            {menu
              .filter((m) =>
                [
                  "Teriyaki Chicken Bowl",
                  "Crispy Glazed Wings",
                  "Street Wok Fried Rice",
                  "Chicken Lettuce Wraps",
                ].includes(m.name),
              )
              .map((m) => (
                <div key={m.id}>
                  <span className="tiny-dot" />
                  {m.name}
                  <ChevronRight size={14} />
                </div>
              ))}
          </div>
          <Button variant="outline" asChild>
            <Link to="/menu">
              View guest menu
              <ArrowRight />
            </Link>
          </Button>
        </aside>
      </div>
      <section className="inventory-section">
        <div className="section-heading">
          <div>
            <h2>Ingredient inventory</h2>
            <span className="subtle-badge">STAFF ONLY</span>
          </div>
          <span className="text-muted-foreground text-sm">Current brands & allergen records</span>
        </div>
        {!staff.ready ? (
          <WorkspaceSkeleton label="Checking staff access" />
        ) : staff.email ? (
          <Suspense fallback={<WorkspaceSkeleton label="Loading inventory" />}>
            <Inventory />
          </Suspense>
        ) : (
          <div className="inventory-locked">
            <LockKeyhole />
            <div>
              <strong>Your ingredient records stay in the kitchen.</strong>
              <p>Sign in to view the connected inventory.</p>
            </div>
            <Button variant="outline" asChild>
              <Link to="/kitchen">
                Staff sign in
                <ArrowRight />
              </Link>
            </Button>
            <DemoStaffButton />
          </div>
        )}
      </section>
    </Shell>
  );
}
function UtensilIcon() {
  return <PackageCheck />;
}
function Inventory() {
  const { data } = useSuspenseQuery(inventoryQuery);
  return (
    <div className="inventory-table">
      <div className="inventory-row table-header">
        <span>Ingredient / current brand</span>
        <span>Allergens</span>
        <span>Recipe links</span>
      </div>
      {data.ingredients.map((i) => (
        <div className="inventory-row" key={i.id}>
          <div>
            <strong>{i.name}</strong>
            <span>{i.active_brand}</span>
          </div>
          <AllergenTags values={i.active_allergens} />
          <span>{affectedDishCount(i.id, data.recipes)} dishes</span>
        </div>
      ))}
    </div>
  );
}
