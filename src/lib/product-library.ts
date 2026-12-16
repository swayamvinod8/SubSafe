import { z } from 'zod';
import { allergens } from './allergens';
import { labelSchema, type LabelResult } from './label-review';

export const knownProductSchema = z.object({
  id: z.string().uuid(), barcode: z.string().nullable(), brand: z.string(), product: z.string(), normalized_key: z.string(),
  ingredient_text: z.string(), detected_allergens: z.array(z.enum(allergens)), may_contain_allergens: z.array(z.enum(allergens)),
  confirmed_kitchens: z.number().int().min(1), previous_detected_allergens: z.array(z.enum(allergens)).nullable(),
  label_changed_at: z.string().nullable(), first_seen_at: z.string(), last_confirmed_at: z.string(),
});
export type KnownProduct = z.infer<typeof knownProductSchema>;
export const recentProductLimit = 5;
export const libraryStatsSchema = z.object({ productCount: z.number(), aiScans: z.number(), instantMatches: z.number() });

export function productName(product: Pick<KnownProduct, 'brand' | 'product'>) {
  return `${product.brand} ${product.product}`.trim();
}
export function allergenChanges(previous: readonly string[], current: readonly string[]) {
  return {
    added: [...new Set(current)].filter(a => !previous.includes(a)),
    removed: [...new Set(previous)].filter(a => !current.includes(a)),
  };
}
export function instantMatchPercent(aiScans: number, instantMatches: number) {
  const total = aiScans + instantMatches;
  return total ? Math.round(instantMatches / total * 100) : 0;
}

const recentChangeDays = 30;
// How much to trust a library record, in words staff can act on.
export function libraryTrust(product: KnownProduct, now = new Date()) {
  const changedRecently = product.label_changed_at !== null && now.getTime() - Date.parse(product.label_changed_at) < recentChangeDays * 86_400_000;
  if (changedRecently) {
    const change = allergenChanges(product.previous_detected_allergens ?? [], product.detected_allergens);
    return { tone: 'warning' as const, title: 'Label changed recently', detail: `A kitchen confirmed a different label for this product${change.added.length ? `: now adds ${change.added.join(', ')}` : ''}${change.removed.length ? `${change.added.length ? ';' : ':'} no longer lists ${change.removed.join(', ')}` : ''}. Check the case you have.` };
  }
  if (product.confirmed_kitchens >= 2) return { tone: 'verified' as const, title: `Confirmed by ${product.confirmed_kitchens} kitchens`, detail: 'The same allergens were confirmed independently by different restaurants.' };
  return { tone: 'single' as const, title: 'Confirmed by 1 kitchen', detail: 'Only one restaurant has confirmed this label so far. Check it carefully.' };
}

export function knownProductLabel(product: KnownProduct): LabelResult {
  return labelSchema.parse({
    brand: product.brand, product: product.product, barcode: product.barcode ?? '', ingredientText: product.ingredient_text,
    detectedAllergens: product.detected_allergens, mayContainAllergens: product.may_contain_allergens,
    confidence: 'high', explanation: 'Saved product record. Compare it with the physical label before publishing.',
    warnings: [],
  });
}
