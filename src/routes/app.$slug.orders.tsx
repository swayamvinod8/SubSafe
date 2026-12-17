import { createFileRoute } from "@tanstack/react-router";
import { ReceiptText } from "lucide-react";
import { PageError, Shell } from "@/components/subsafe-shell";
import { OrderBoard } from "@/components/order-board";
import { pageHead } from "@/lib/subsafe";

export const Route = createFileRoute("/app/$slug/orders")({
  head: () => pageHead("Orders", "Live table orders with the guest's allergies on every ticket."),
  component: Orders,
  errorComponent: PageError,
});

function Orders() {
  return <Shell current="orders">
    <div className="page-heading"><div><div className="eyebrow">FROM THE TABLES</div><h1>Orders</h1><p>Every ticket shows the guest’s allergies. “May contain” dishes wait for a server to check with the guest before they’re cooked.</p></div><span className="page-label"><ReceiptText size={15} />Staff only</span></div>
    <OrderBoard />
  </Shell>;
}
