import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { requireStaffAccess } from './staff-access';

export const getGuestMenu = createServerFn({ method: "GET" }).handler(async () => {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("The menu connection is unavailable.");
  const client = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`)
          headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
  const { data, error } = await client.rpc("guest_menu_live");
  if (error) throw new Error("Unable to load the current menu. Please retry.");
  return data;
});

export const getStaffInventory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireStaffAccess(context.supabase);
    const [ingredients, recipes, logs] = await Promise.all([
      context.supabase.from("ingredients").select("*").order("name"),
      context.supabase.from("recipe_ingredients").select("*"),
      context.supabase
        .from("substitution_logs")
        .select("*")
        .order("created_at", { ascending: false }),
    ]);
    if (ingredients.error || recipes.error || logs.error)
      throw new Error("Unable to load the kitchen records.");
    return { ingredients: ingredients.data, recipes: recipes.data, logs: logs.data };
  });
