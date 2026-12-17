import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { PageError } from "@/components/subsafe-shell";
import { TableOrder } from "@/components/table-order";
import { WorkspaceSkeleton } from "@/components/workspace-skeleton";
import { getTableMenu } from "@/lib/subsafe.functions";
import { pageHead } from "@/lib/subsafe";

const tableMenuQuery = (code: string) => queryOptions({
  queryKey: ["table-menu", code],
  queryFn: () => getTableMenu({ data: { code } }),
  staleTime: 0,
  refetchInterval: 30_000,
});

// The page a table's QR code opens: /t/<code>.
export const Route = createFileRoute("/t/$code")({
  loader: async ({ context, params }) => {
    const menu = await context.queryClient.ensureQueryData(tableMenuQuery(params.code));
    return { name: menu?.restaurant.name ?? "Menu" };
  },
  head: ({ loaderData }) => pageHead(`${loaderData?.name ?? "Menu"} · order from your table`, "See what’s safe for your allergies, order and call a server from your table."),
  component: TablePage,
  pendingComponent: () => <div className="ss-table"><WorkspaceSkeleton label="Loading the menu" /></div>,
  errorComponent: PageError,
});

function TablePage() {
  const { code } = Route.useParams();
  const { data } = useSuspenseQuery(tableMenuQuery(code));
  if (!data) return <div className="ss-table"><div className="ss-guest-empty">
    <h1>This table code isn’t active</h1>
    <p>Ask a server for help, or check the QR code on your table again.</p>
    <Button asChild variant="outline"><Link to="/">Go to SubSafe</Link></Button>
  </div></div>;
  return <TableOrder code={code} menu={data} />;
}
