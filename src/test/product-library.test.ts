import { describe, expect, it } from 'vitest';
import { allergenChanges, instantMatchPercent, knownProductLabel, libraryTrust, productName, recentProductLimit, type KnownProduct } from '@/lib/product-library';

const product: KnownProduct = {
  id: '00000000-0000-4000-8000-000000000003', barcode: '000000100017', brand: 'Demo Brand B', product: 'Teriyaki Glaze', normalized_key: 'demo brand b teriyaki glaze',
  ingredient_text: 'soy sauce, sesame oil', detected_allergens: ['Soybeans', 'Sesame'], may_contain_allergens: [], confirmed_kitchens: 3,
  previous_detected_allergens: null, label_changed_at: null, first_seen_at: '2026-11-01T00:00:00Z', last_confirmed_at: '2026-12-15T00:00:00Z',
};
const now = new Date('2026-12-16T12:00:00Z');
describe('Shared product library', () => {
  it('offers five recent products', () => { expect(recentProductLimit).toBe(5); });
  it('reports added and removed allergens separately', () => {
    expect(allergenChanges(['Soybeans', 'Milk'], ['Soybeans', 'Sesame'])).toEqual({ added: ['Sesame'], removed: ['Milk'] });
  });
  it('computes the instant match rate', () => {
    expect(instantMatchPercent(3, 1)).toBe(25);
    expect(instantMatchPercent(0, 0)).toBe(0);
  });
  it('says how many kitchens confirmed a label', () => {
    expect(libraryTrust(product, now)).toMatchObject({ tone: 'verified', title: 'Confirmed by 3 kitchens' });
    expect(libraryTrust({ ...product, confirmed_kitchens: 1 }, now).tone).toBe('single');
  });
  it('warns when a label changed in the last 30 days, naming what moved', () => {
    const changed = { ...product, confirmed_kitchens: 1, previous_detected_allergens: ['Soybeans'] as KnownProduct['detected_allergens'], label_changed_at: '2026-12-10T00:00:00Z' };
    const trust = libraryTrust(changed, now);
    expect(trust.tone).toBe('warning');
    expect(trust.detail).toContain('now adds Sesame');
    expect(libraryTrust({ ...changed, label_changed_at: '2026-10-01T00:00:00Z' }, now).tone).toBe('single');
  });
  it('turns a library record into a label for review', () => {
    expect(productName(product)).toBe('Demo Brand B Teriyaki Glaze');
    expect(knownProductLabel(product)).toMatchObject({ barcode: '000000100017', detectedAllergens: ['Soybeans', 'Sesame'] });
  });
});
