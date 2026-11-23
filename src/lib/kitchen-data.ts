import type { getStaffInventory } from "./subsafe.functions";

export type KitchenData = Awaited<ReturnType<typeof getStaffInventory>>;
export type AuditLog = KitchenData["logs"][number];

export function kitchenSummary(data: KitchenData, now: Date) {
  const activeLogs = data.logs.filter(log => log.status === "ACTIVE");
  const activeIds = new Set(activeLogs.map(log => log.ingredient_id));
  const affectedIds = new Set(data.recipes.filter(r => activeIds.has(r.ingredient_id)).map(r => r.menu_item_id));
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 1);
  const scansToday = data.logs.filter(log => log.source === "PHOTO" && new Date(log.created_at) >= start && new Date(log.created_at) < end).length;
  return { activeLogs, activeCount: activeLogs.length, affectedCount: affectedIds.size, scansToday };
}

export function shiftBriefing(data: KitchenData) {
  return data.logs.filter(log => log.status === "ACTIVE").map(log => {
    const ingredient = data.ingredients.find(i => i.id === log.ingredient_id);
    const count = new Set(data.recipes.filter(r => r.ingredient_id === log.ingredient_id).map(r => r.menu_item_id)).size;
    const change = log.newly_added_allergens.length ? `adds ${log.newly_added_allergens.join(", ")}` : "has no newly added confirmed allergens";
    const warnings = log.may_contain_allergens.length ? ` Separate may-contain warnings: ${log.may_contain_allergens.join(", ")}.` : "";
    return `Ingredient update: ${log.scanned_brand} ${change}. Review ${count} affected ${count === 1 ? "dish" : "dishes"} (${ingredient?.name ?? "Ingredient unavailable"}) and notify staff before service.${warnings}`;
  }).join("\n\n");
}

export function currentMenuUrl(origin: string) {
  return new URL("/menu", origin).href;
}