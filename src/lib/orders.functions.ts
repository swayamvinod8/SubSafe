import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { editorRoles, friendlyError, requireRole } from "./staff-access";

const uuid = z.string().uuid();
const restaurantId = uuid;

// Everything the order board shows: open orders (and the last few hours of served ones),
// their dishes, the tables, and open "call a server" requests.
export const getOrderBoard = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId);
    const since = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
    const [orders, tables, requests] = await Promise.all([
      context.supabase.from("orders").select("*").eq("restaurant_id", data.restaurantId).neq("status", "awaiting_payment").gte("created_at", since).order("created_at", { ascending: true }).limit(200),
      context.supabase.from("restaurant_tables").select("id, label").eq("restaurant_id", data.restaurantId),
      context.supabase.from("table_requests").select("*").eq("restaurant_id", data.restaurantId).in("status", ["open", "on_the_way"]).order("created_at", { ascending: true }),
    ]);
    if (orders.error || tables.error || requests.error) throw new Error("Orders could not be loaded.");
    const ids = orders.data.map((o) => o.id);
    const items = ids.length ? await context.supabase.from("order_items").select("*").in("order_id", ids) : { data: [], error: null };
    if (items.error) throw new Error("Orders could not be loaded.");
    const label = new Map(tables.data.map((t) => [t.id, t.label]));
    return {
      orders: orders.data.map((o) => ({ ...o, tableLabel: label.get(o.table_id) ?? "?", items: items.data.filter((i) => i.order_id === o.id) })),
      requests: requests.data.map((r) => ({ ...r, tableLabel: label.get(r.table_id) ?? "?" })),
    };
  });
export type OrderBoard = Awaited<ReturnType<typeof getOrderBoard>>;
export type BoardOrder = OrderBoard["orders"][number];

export const moveOrder = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId, orderId: uuid, status: z.enum(["cooking", "ready", "served", "cancelled"]) }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId);
    const { error } = await context.supabase.rpc("set_order_status", { p_order_id: data.orderId, p_status: data.status });
    return error ? { ok: false as const, error: friendlyError(error, "The order couldn’t be updated.") } : { ok: true as const };
  });

// A server checked a "may contain" dish with the guest. Taking a card-paid dish off sends its refund.
export const resolveDish = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId, itemId: uuid, safe: z.boolean() }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId);
    const { data: result, error } = await context.supabase.rpc("resolve_order_item", { p_item_id: data.itemId, p_safe: data.safe });
    if (error) return { ok: false as const, error: friendlyError(error, "The dish couldn’t be updated.") };
    const parsed = z.object({ refundDue: z.boolean(), refundCents: z.number() }).parse(result);
    if (!parsed.refundDue) return { ok: true as const, refund: null };
    const { sendDueRefund } = await import("./payments.functions");
    const sent = await sendDueRefund(data.itemId);
    return { ok: true as const, refund: { cents: parsed.refundCents, sent } };
  });

export const markPaidAtTable = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId, orderId: uuid }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId);
    const { error } = await context.supabase.rpc("mark_paid_at_table", { p_order_id: data.orderId });
    return error ? { ok: false as const, error: friendlyError(error, "Payment couldn’t be recorded.") } : { ok: true as const };
  });

export const answerRequest = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId, requestId: uuid, status: z.enum(["on_the_way", "done"]) }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId);
    const { error } = await context.supabase.rpc("update_table_request", { p_request_id: data.requestId, p_status: data.status });
    return error ? { ok: false as const, error: friendlyError(error, "The request couldn’t be updated.") } : { ok: true as const };
  });

// ─── Tables, QR codes and ordering settings (owners and managers) ──────────
export const getTables = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId);
    const [tables, restaurant] = await Promise.all([
      context.supabase.from("restaurant_tables").select("*").eq("restaurant_id", data.restaurantId).order("created_at"),
      context.supabase.from("restaurants").select("ordering_enabled, tax_rate, cuisine, listed, stripe_account_id, payments_ready, is_demo").eq("id", data.restaurantId).single(),
    ]);
    if (tables.error || restaurant.error) throw new Error("Tables could not be loaded.");
    const r = restaurant.data;
    return {
      tables: tables.data,
      settings: { orderingEnabled: r.ordering_enabled, taxRate: Number(r.tax_rate), cuisine: r.cuisine, listed: r.listed, stripeConnected: Boolean(r.stripe_account_id), paymentsReady: r.payments_ready, isDemo: r.is_demo },
    };
  });
export type TablesPage = Awaited<ReturnType<typeof getTables>>;

export const saveTable = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId, tableId: uuid.nullable(), label: z.string().trim().min(1).max(40), active: z.boolean() }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId, editorRoles);
    // The database function treats a null id as "add a table".
    const { error } = await context.supabase.rpc("save_table", { p_restaurant_id: data.restaurantId, p_table_id: data.tableId as string, p_label: data.label, p_active: data.active });
    return error ? { ok: false as const, error: friendlyError(error, "The table couldn’t be saved.") } : { ok: true as const };
  });

export const newTableCode = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId, tableId: uuid }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId, editorRoles);
    const { error } = await context.supabase.rpc("new_code_for_table", { p_restaurant_id: data.restaurantId, p_table_id: data.tableId });
    return error ? { ok: false as const, error: friendlyError(error, "A new code couldn’t be made.") } : { ok: true as const };
  });

export const deleteTable = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId, tableId: uuid }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId, editorRoles);
    const { error } = await context.supabase.rpc("delete_table", { p_restaurant_id: data.restaurantId, p_table_id: data.tableId });
    return error ? { ok: false as const, error: friendlyError(error, "The table couldn’t be removed.") } : { ok: true as const };
  });

export const saveOrderingSettings = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    restaurantId, orderingEnabled: z.boolean(), taxRatePercent: z.number().min(0).max(20), cuisine: z.string().trim().max(60), listed: z.boolean(),
  }).parse(data))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, data.restaurantId, editorRoles);
    const { error } = await context.supabase.rpc("update_ordering_settings", {
      p_restaurant_id: data.restaurantId, p_ordering_enabled: data.orderingEnabled, p_tax_rate: Math.round(data.taxRatePercent * 100) / 10000, p_cuisine: data.cuisine, p_listed: data.listed,
    });
    return error ? { ok: false as const, error: friendlyError(error, "Settings couldn’t be saved.") } : { ok: true as const };
  });
