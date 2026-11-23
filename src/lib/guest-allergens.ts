export const menuPollInterval = 2_000;
export const guestReminder = "Ingredient information may be incomplete. Tell staff about your allergy and ask about cross contact.";

export function selectedAllergenState(
  dish: { current_allergens: string[]; added_allergens: string[]; has_substitution: boolean },
  allergen: string,
) {
  const contains = dish.current_allergens.includes(allergen);
  return { contains, updated: contains && dish.has_substitution && dish.added_allergens.includes(allergen) };
}

export function chartCells(dish: { current_allergens: string[] }, supported: readonly string[]) {
  return supported.map((allergen) => dish.current_allergens.includes(allergen));
}