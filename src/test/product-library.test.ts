import { describe, expect, it } from 'vitest';
import { allergenChanges, instantMatchPercent, normalizedProductKey, recentProductLimit } from '@/lib/product-library';
import { publishSchema } from '@/lib/label-review';

describe('Shared product library rules', () => {
  it('limits the recent quick picks to five products', () => {
    expect(recentProductLimit).toBe(5);
  });
  it('normalizes brand plus product by lowercasing and trimming', () => {
    expect(normalizedProductKey('  Demo Brand B Teriyaki', 'Teriyaki sauce  ')).toBe('demo brand b teriyaki teriyaki sauce');
  });
  it('reports added and removed allergens separately', () => {
    expect(allergenChanges(['Soybeans', 'Milk'], ['Soybeans', 'Sesame'])).toEqual({ added: ['Sesame'], removed: ['Milk'] });
  });
  it('keeps may-contain differences separate from contained allergens', () => {
    expect(allergenChanges(['Soybeans'], ['Soybeans'])).toEqual({ added: [], removed: [] });
    expect(allergenChanges(['Milk'], ['Sesame'])).toEqual({ added: ['Sesame'], removed: ['Milk'] });
  });
  it('counts only no-AI selections as instant matches', () => {
    expect(instantMatchPercent(3, 1)).toBe(25);
    expect(instantMatchPercent(0, 0)).toBe(0);
    expect(instantMatchPercent(0, 2)).toBe(100);
  });
  it('requires a library product ID and staff confirmation for known-product publishing', () => {
    const input = { ingredientId: '00000000-0000-4000-8000-000000000001', logId: '00000000-0000-4000-8000-000000000002', brand: 'Demo Brand B', ingredientText: 'sesame', detectedAllergens: ['Sesame'], mayContainAllergens: [], source: 'KNOWN_PRODUCT', photoPath: null, checked: true };
    expect(publishSchema.safeParse(input).success).toBe(false);
    const valid = { ...input, knownProductId: '00000000-0000-4000-8000-000000000003' };
    expect(publishSchema.safeParse(valid).success).toBe(true);
    expect(publishSchema.safeParse({ ...valid, checked: false }).success).toBe(false);
    expect(publishSchema.safeParse({ ...valid, photoPath: 'someone/photo.jpg' }).success).toBe(false);
  });
});