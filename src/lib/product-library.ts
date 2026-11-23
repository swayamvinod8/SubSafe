import { z } from 'zod';
import { labelSchema, supportedAllergens } from './label-review';

export const knownProductSchema = z.object({
  id: z.string().uuid(), brand_and_product: z.string(), normalized_key: z.string(),
  brand: z.string(), product: z.string(), extracted_ingredients: z.string(),
  detected_allergens: z.array(z.enum(supportedAllergens)),
  may_contain_allergens: z.array(z.enum(supportedAllergens)), times_seen: z.number().int().min(1),
  first_seen_at: z.string(), last_seen_at: z.string(), last_photo_url: z.string().nullable(),
});
export type KnownProduct = z.infer<typeof knownProductSchema>;
export const recentProductLimit = 5;
export const scanLibrarySchema = z.object({
  product: knownProductSchema, matched: z.boolean(),
  previousDetected: z.array(z.enum(supportedAllergens)),
  previousMayContain: z.array(z.enum(supportedAllergens)),
});
export type ScanLibrary = z.infer<typeof scanLibrarySchema>;
export const libraryStatsSchema = z.object({ productCount: z.number(), aiScans: z.number(), instantMatches: z.number() });
export function normalizedProductKey(brand: string, product: string) {
  return `${brand} ${product}`.trim().toLowerCase();
}
export function allergenChanges(previous: string[], current: string[]) {
  return {
    added: [...new Set(current)].filter(a => !previous.includes(a)),
    removed: [...new Set(previous)].filter(a => !current.includes(a)),
  };
}
export function instantMatchPercent(aiScans: number, instantMatches: number) {
  const total = aiScans + instantMatches;
  return total ? Math.round(instantMatches / total * 100) : 0;
}
export function knownProductLabel(product: KnownProduct) {
  return labelSchema.parse({
    brand: product.brand, product: product.product, ingredientText: product.extracted_ingredients,
    detectedAllergens: product.detected_allergens, mayContainAllergens: product.may_contain_allergens,
    confidence: 'high', explanation: 'Stored product record. Staff must compare the current physical label before publishing.',
    warnings: [],
  });
}