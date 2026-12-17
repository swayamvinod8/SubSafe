import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { requireRole } from './staff-access';

function publicClient() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("The menu connection is unavailable.");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}

// Public: anyone with the QR code can read a restaurant's current allergen menu.
export const getGuestMenu = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) => z.object({ slug: z.string().max(60) }).parse(data))
  .handler(async ({ data }) => {
    const client = publicClient();
    const [restaurant, menu] = await Promise.all([
      client.rpc("restaurant_public", { p_slug: data.slug }),
      client.rpc("guest_menu_live", { p_slug: data.slug }),
    ]);
    if (restaurant.error || menu.error) throw new Error("Unable to load the current menu. Please retry.");
    return { restaurant: restaurant.data[0] ?? null, items: menu.data };
  });

export const getStaffInventory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const role = await requireRole(context.supabase, data.restaurantId);
    const id = data.restaurantId;
    const [ingredients, dishes, recipes, logs, samples] = await Promise.all([
      context.supabase.from("ingredients").select("*").eq("restaurant_id", id).order("name"),
      context.supabase.from("menu_items").select("*").eq("restaurant_id", id).order("category").order("sort_order").order("name"),
      context.supabase.from("recipe_ingredients").select("*").eq("restaurant_id", id),
      context.supabase.from("substitution_logs").select("*").eq("restaurant_id", id).order("created_at", { ascending: false }).limit(500),
      context.supabase.from("demo_samples").select("*").order("label"),
    ]);
    if (ingredients.error || dishes.error || recipes.error || logs.error || samples.error) throw new Error("Unable to load the kitchen records.");
    return { role, ingredients: ingredients.data, dishes: dishes.data, recipes: recipes.data, logs: logs.data, demoSamples: samples.data };
  });

const tableMenuSchema = z.object({
  restaurant: z.object({ id: z.string().uuid(), slug: z.string(), name: z.string(), city: z.string(), isDemo: z.boolean(), orderingEnabled: z.boolean(), taxRate: z.coerce.number(), cardPayments: z.boolean() }),
  table: z.object({ id: z.string().uuid(), label: z.string() }),
  items: z.array(z.custom<Database["public"]["Functions"]["guest_menu_live"]["Returns"][number]>()),
}).nullable();
export type TableMenu = NonNullable<z.infer<typeof tableMenuSchema>>;

// Public: the menu for one table, from the code in the table's QR link.
export const getTableMenu = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) => z.object({ code: z.string().max(20) }).parse(data))
  .handler(async ({ data }) => {
    const { data: menu, error } = await publicClient().rpc("table_menu", { p_code: data.code });
    if (error) throw new Error("Unable to load the menu. Please retry.");
    return tableMenuSchema.parse(menu);
  });

const directorySchema = z.array(z.object({
  slug: z.string(), name: z.string(), city: z.string(), cuisine: z.string(), is_demo: z.boolean(),
  dishes: z.array(z.object({ contains: z.array(z.string()), mayContain: z.array(z.string()) })),
}));
export type DirectoryRestaurant = z.infer<typeof directorySchema>[number];

// Public: restaurants that chose to be listed, with each dish's allergens for "safe for you" counts.
export const getDirectory = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) => z.object({ city: z.string().trim().max(80).default("") }).parse(data))
  .handler(async ({ data }) => {
    const { data: rows, error } = await publicClient().rpc("public_restaurants", { p_city: data.city });
    if (error) throw new Error("Restaurants could not be loaded.");
    return directorySchema.parse(rows);
  });
