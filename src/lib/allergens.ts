// The nine major food allergens, in the order every screen shows them.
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
export type Allergen = (typeof allergens)[number];

export function isAllergen(value: string): value is Allergen {
  return (allergens as readonly string[]).includes(value);
}

// "Wheat,Sesame" in the URL ↔ ["Wheat", "Sesame"]. Unknown names are dropped.
export function parseAllergenList(value: unknown): Allergen[] {
  if (typeof value !== "string" || !value) return [];
  return allergens.filter((a) => value.split(",").map((part) => part.trim()).includes(a));
}
export function allergenListParam(list: readonly string[]) {
  return allergens.filter((a) => list.includes(a)).join(",");
}

export function sortAllergens(list: readonly string[]) {
  return allergens.filter((a) => list.includes(a));
}
