import { queryOptions } from "@tanstack/react-query";
import { getGuestMenu, getStaffInventory } from "./subsafe.functions";
import { getMyRestaurants, getTeam } from "./restaurant.functions";
import { getProductLibrary } from "./product-library.functions";
import { getNetwork } from "./network.functions";

export { allergens } from "./allergens";
export const demoSlug = "mesa-street-kitchen";

// Every staff query key starts with "staff" so signing out can clear them all at once.
export const guestMenuQuery = (slug: string) => queryOptions({
  queryKey: ["guest-menu", slug],
  queryFn: () => getGuestMenu({ data: { slug } }),
  staleTime: 0,
});
export const myRestaurantsQuery = queryOptions({
  queryKey: ["staff", "my-restaurants"],
  queryFn: () => getMyRestaurants(),
});
export const inventoryQuery = (restaurantId: string) => queryOptions({
  queryKey: ["staff", "inventory", restaurantId],
  queryFn: () => getStaffInventory({ data: { restaurantId } }),
});
export const productLibraryQuery = (restaurantId: string) => queryOptions({
  queryKey: ["staff", "product-library", restaurantId],
  queryFn: () => getProductLibrary({ data: { restaurantId } }),
});
export const networkQuery = (restaurantId: string) => queryOptions({
  queryKey: ["staff", "network", restaurantId],
  queryFn: () => getNetwork({ data: { restaurantId } }),
});
export const teamQuery = (restaurantId: string) => queryOptions({
  queryKey: ["staff", "team", restaurantId],
  queryFn: () => getTeam({ data: { restaurantId } }),
});

export type GuestMenu = Awaited<ReturnType<typeof getGuestMenu>>;
export type MenuItem = GuestMenu["items"][number];
export type Inventory = Awaited<ReturnType<typeof getStaffInventory>>;

export function affectedDishCount(ingredientId: string, recipes: { ingredient_id: string; menu_item_id: string }[]) {
  return new Set(recipes.filter((r) => r.ingredient_id === ingredientId).map((r) => r.menu_item_id)).size;
}
export function guestMenuPath(slug: string) {
  return `/r/${slug}`;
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
