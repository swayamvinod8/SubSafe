import { queryOptions } from "@tanstack/react-query";
import { getGuestMenu, getStaffInventory } from "./subsafe.functions";
export const allergens = [
  "Milk",
  "Eggs",
  "Fish",
  "Shellfish",
  "Tree Nuts",
  "Peanuts",
  "Wheat",
  "Soybeans",
  "Sesame",
] as const;
export const menuQuery = queryOptions({
  queryKey: ["guest-menu"],
  queryFn: () => getGuestMenu(),
  staleTime: 0,
});
export const inventoryQuery = queryOptions({
  queryKey: ["staff-inventory"],
  queryFn: () => getStaffInventory(),
});
export type MenuItem = Awaited<ReturnType<typeof getGuestMenu>>[number];
export function unionAllergens(staticAllergens: string[], ingredientAllergens: string[][]) {
  return [...new Set([...staticAllergens, ...ingredientAllergens.flat()])].sort();
}
export function affectedDishCount(
  ingredientId: string,
  recipes: { ingredient_id: string; menu_item_id: string }[],
) {
  return new Set(recipes.filter((r) => r.ingredient_id === ingredientId).map((r) => r.menu_item_id))
    .size;
}
export function pageHead(title: string, description: string) {
  return {
    meta: [
      { title: `${title} · SubSafe` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} · SubSafe` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  };
}
