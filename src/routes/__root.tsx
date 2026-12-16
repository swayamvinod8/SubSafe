import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { StaffContext } from "@/components/subsafe-shell";
import { staffCheckError, withStaffDeadline } from '@/lib/staff-session';
import { Toaster } from '@/components/ui/sonner';
import { WorkspaceSkeleton } from '@/components/workspace-skeleton';
import { useFeedbackToast } from '@/components/use-feedback-toast';

import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Each content route, / included, sets its own head().
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "SubSafe · Live allergen menus for restaurants" },
      {
        name: "description",
        content: "Catch supplier brand swaps at the back door and keep every guest allergen menu current.",
      },
      { property: "og:title", content: "SubSafe · Live allergen menus for restaurants" },
      {
        property: "og:description",
        content: "Catch supplier brand swaps at the back door and keep every guest allergen menu current.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  pendingComponent: WorkspaceSkeleton,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const [staff, setStaff] = useState<{ email: string | null; userId: string | null; ready: boolean; error?: string }>({
    email: null,
    userId: null,
    ready: false,
  });
  useFeedbackToast(staff.error);
  useEffect(() => {
    let alive = true;
    let revision = 0;
    const refresh = async () => {
      const current = ++revision;
      try {
        const user = await withStaffDeadline(async () => {
          const { data, error } = await supabase.auth.getUser();
          if (error && error.name !== 'AuthSessionMissingError') throw error;
          return data.user;
        });
        if (!alive || current !== revision) return;
        setStaff({ email: user?.email ?? null, userId: user?.id ?? null, ready: true });
        if (!user) queryClient.removeQueries({ queryKey: ['staff'] });
      } catch {
        if (!alive || current !== revision) return;
        setStaff({ email: null, userId: null, ready: true, error: staffCheckError });
        queryClient.removeQueries({ queryKey: ['staff'] });
      }
    };
    const { data: subscription } = supabase.auth.onAuthStateChange((event) => {
      if (!["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event)) return;
      if (event === "SIGNED_OUT") {
        ++revision;
        setStaff({ email: null, userId: null, ready: true });
        queryClient.removeQueries({ queryKey: ['staff'] });
      }
      else {
        queueMicrotask(() => { void refresh(); });
        void queryClient.invalidateQueries({ queryKey: ['staff'] });
      }
      void router.invalidate();
    });
    void refresh();
    return () => {
      alive = false;
      subscription.subscription.unsubscribe();
    };
  }, [queryClient, router]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <StaffContext.Provider value={staff}>
        <Outlet />
        <Toaster position="bottom-right" closeButton />
      </StaffContext.Provider>
    </QueryClientProvider>
  );
}
