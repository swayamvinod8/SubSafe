import type { getStaffInventory } from "./subsafe.functions";
import { localDate, swapAttention } from "./swap-status";

export type KitchenData = Awaited<ReturnType<typeof getStaffInventory>>;
export type AuditLog = KitchenData["logs"][number];

export function dishesUsing(data: Pick<KitchenData, "recipes" | "dishes">, ingredientId: string) {
  const ids = new Set(data.recipes.filter(r => r.ingredient_id === ingredientId).map(r => r.menu_item_id));
  return data.dishes.filter(d => ids.has(d.id));
}

// One row per swap in use right now, with what staff need to say and do about it.
export function activeSwaps(data: KitchenData, timeZone: string, now = new Date()) {
  return data.logs.filter(log => log.status === "ACTIVE").map(log => ({
    log,
    ingredient: data.ingredients.find(i => i.id === log.ingredient_id),
    dishes: dishesUsing(data, log.ingredient_id),
    attention: swapAttention(log, timeZone, now),
  }));
}

export function kitchenSummary(data: KitchenData, timeZone: string, now = new Date()) {
  const swaps = activeSwaps(data, timeZone, now);
  const affected = new Set(swaps.flatMap(s => s.dishes.map(d => d.id)));
  const today = localDate(timeZone, now);
  const checksToday = data.logs.filter(log => localDate(timeZone, log.created_at) === today).length;
  return {
    swaps,
    activeCount: swaps.length,
    affectedCount: affected.size,
    checksToday,
    needsCheck: swaps.filter(s => s.attention.needsCheck || s.attention.overdue),
    unverified: data.ingredients.filter(i => i.allergens_unverified),
  };
}

export function shiftBriefing(data: KitchenData, timeZone: string, now = new Date()) {
  return activeSwaps(data, timeZone, now).map(({ log, ingredient, dishes }) => {
    const change = log.newly_added_allergens.length ? `adds ${log.newly_added_allergens.join(", ")}` : "adds no new allergens";
    const warnings = log.may_contain_allergens.length ? ` Separate "may contain" warning: ${log.may_contain_allergens.join(", ")}.` : "";
    const names = dishes.map(d => d.name).join(", ") || "no dishes";
    return `${ingredient?.name ?? "Ingredient"}: now ${log.scanned_brand}, ${change}. Dishes: ${names}.${warnings}`;
  }).join("\n\n");
}

export function guestMenuUrl(origin: string, slug: string) {
  return new URL(`/r/${slug}`, origin).href;
}
