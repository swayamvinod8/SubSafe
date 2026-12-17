import { createFileRoute } from "@tanstack/react-router";
import { QrCode } from "lucide-react";
import { PageError, Shell } from "@/components/subsafe-shell";
import { TablesPage } from "@/components/tables-page";
import { pageHead } from "@/lib/subsafe";

export const Route = createFileRoute("/app/$slug/tables")({
  head: () => pageHead("Tables & QR codes", "A QR code for every table, ordering settings and card payments."),
  component: Tables,
  errorComponent: PageError,
});

function Tables() {
  return <Shell current="tables">
    <div className="page-heading"><div><div className="eyebrow">ORDERING</div><h1>Tables &amp; QR codes</h1><p>Print a code for each table. Guests scan it to see what’s safe for them, order, and call a server.</p></div><span className="page-label"><QrCode size={15} />Staff only</span></div>
    <TablesPage />
  </Shell>;
}
