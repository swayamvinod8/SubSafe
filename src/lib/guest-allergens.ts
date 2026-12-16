import type { Allergen } from "./allergens";

// Backup polling when the live connection is down; live updates arrive instantly otherwise.
export const menuPollInterval = 5_000;
export const guestReminder = "Ingredient information may be incomplete. Tell staff about your allergy and ask about cross contact.";
export const rememberedAllergiesKey = "subsafe:my-allergies";

type GuestDish = {
  current_allergens: string[];
  added_allergens: string[];
  may_contain_allergens: string[];
  has_substitution: boolean;
};

// safe: none of your allergens listed · ask: only a "may contain" warning matches ·
// unsafe: contains one of your allergens · unchecked: you haven't picked any allergies yet.
export type DishStatus = "safe" | "ask" | "unsafe" | "unchecked";

export function dishStatus(dish: GuestDish, selected: readonly Allergen[]) {
  const contains = selected.filter((a) => dish.current_allergens.includes(a));
  const mayContain = selected.filter((a) => !contains.includes(a) && dish.may_contain_allergens.includes(a));
  const changedForYou = contains.filter((a) => dish.has_substitution && dish.added_allergens.includes(a));
  const status: DishStatus = !selected.length ? "unchecked" : contains.length ? "unsafe" : mayContain.length ? "ask" : "safe";
  return { status, contains, mayContain, changedForYou };
}

const order: Record<DishStatus, number> = { safe: 0, unchecked: 0, ask: 1, unsafe: 2 };

// Safe dishes first, then "ask staff", then unsafe. Keeps the menu's own order within each group.
export function sortForGuest<T extends GuestDish>(dishes: readonly T[], selected: readonly Allergen[]) {
  return dishes
    .map((dish, index) => ({ dish, index, status: dishStatus(dish, selected).status }))
    .sort((a, b) => order[a.status] - order[b.status] || a.index - b.index)
    .map((entry) => entry.dish);
}

export function safeCount(dishes: readonly GuestDish[], selected: readonly Allergen[]) {
  return dishes.filter((dish) => dishStatus(dish, selected).status === "safe").length;
}

export function chartCells(dish: { current_allergens: string[] }, supported: readonly string[]) {
  return supported.map((allergen) => dish.current_allergens.includes(allergen));
}
