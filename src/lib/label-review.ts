import { z } from "zod";

export const supportedAllergens = [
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
const allergen = z.enum(supportedAllergens);
export const labelSchema = z
  .object({
    product: z.string().max(200),
    brand: z.string().max(200),
    ingredientText: z.string().max(12000),
    detectedAllergens: z.array(allergen).max(9),
    mayContainAllergens: z.array(allergen).max(9),
    confidence: z.enum(["high", "medium", "low"]),
    explanation: z.string().max(1000),
    warnings: z.array(z.string().max(500)).max(10),
  })
  .strict();
export type LabelResult = z.infer<typeof labelSchema>;
export const publishSchema = z
  .object({
    ingredientId: z.string().uuid(),
    brand: z.string().trim().min(1).max(200),
    ingredientText: z.string().trim().min(1).max(12000),
    detectedAllergens: z.array(allergen).max(9),
    mayContainAllergens: z.array(allergen).max(9),
    source: z.enum(["PHOTO", "DEMO_SAMPLE", "KNOWN_PRODUCT"]),
    knownProductId: z.string().uuid().optional(),
    photoPath: z.string().max(500).nullable(),
    checked: z.literal(true),
    logId: z.string().uuid(),
  })
  .refine(
    (d) => (d.source === "PHOTO" ? Boolean(d.photoPath) : d.photoPath === null),
    "Photo source must match the saved photo",
  )
  .refine(
    (d) => d.source !== 'KNOWN_PRODUCT' || Boolean(d.knownProductId),
    'Select a stored library product',
  );
export function newlyAddedAllergens(defaults: string[], confirmed: string[]) {
  return [...new Set(confirmed)].filter((a) => !defaults.includes(a));
}
export function affectedMenuIds(
  ingredientId: string,
  recipes: { ingredient_id: string; menu_item_id: string }[],
) {
  return [
    ...new Set(recipes.filter((r) => r.ingredient_id === ingredientId).map((r) => r.menu_item_id)),
  ];
}
export const demoSamples: { label: string; ingredientName: string; result: LabelResult }[] = [
  {
    label: "Demo: Teriyaki with added Sesame",
    ingredientName: "House Teriyaki Glaze",
    result: {
      product: "Teriyaki sauce",
      brand: "Demo Brand B Teriyaki",
      ingredientText: "water, soy sauce, sugar, sesame",
      detectedAllergens: ["Soybeans", "Sesame"],
      mayContainAllergens: [],
      confidence: "high",
      explanation: "Fictional demo sample supplied for testing. Not analyzed by AI.",
      warnings: [],
    },
  },
  {
    label: "Demo: Bun with added Milk and Sesame",
    ingredientName: "Brioche Burger Bun",
    result: {
      product: "Burger bun",
      brand: "Demo Brand B Bun",
      ingredientText: "wheat flour, milk, sesame",
      detectedAllergens: ["Wheat", "Milk", "Sesame"],
      mayContainAllergens: [],
      confidence: "high",
      explanation: "Fictional demo sample supplied for testing. Not analyzed by AI.",
      warnings: [],
    },
  },
];
