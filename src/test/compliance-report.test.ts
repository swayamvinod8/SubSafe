import { describe, expect, it } from 'vitest';
import { defaultReportDays, reportPeriod, reportSummary } from '@/lib/compliance-report';
import { publishSchema } from '@/lib/label-review';
import type { AuditLog } from '@/lib/kitchen-data';

const log: AuditLog = { id: 'swap', ingredient_id: 'glaze', scanned_brand: 'Replacement', extracted_ingredients: 'soy, sesame', detected_allergens: ['Soybeans', 'Sesame'], may_contain_allergens: ['Milk'], newly_added_allergens: ['Sesame'], affected_menu_items: ['bowl', 'wings'], photo_url: null, source: 'DEMO_SAMPLE', status: 'ACTIVE', created_at: '2026-11-23T12:00:00Z', reverted_at: null };
describe('Compliance report records', () => {
  it('defaults to the last seven days', () => {
    expect(defaultReportDays).toBe(7);
    const now = new Date(2026, 10, 23, 12);
    expect(reportPeriod(now).start).toEqual(new Date(2026, 10, 16, 12));
    expect(reportPeriod(now).end).toEqual(now);
  });
  it('includes active and reverted logs in the period, excluding older and future entries', () => {
    const { start, end } = reportPeriod(new Date('2026-11-23T12:00:00Z'));
    const summary = reportSummary([log, { ...log, status: 'REVERTED', created_at: start.toISOString() }, { ...log, created_at: '2026-11-15T12:00:00Z' }, { ...log, created_at: '2026-11-24T12:00:00Z' }], start, end);
    expect(summary.substitutions).toBe(2);
  });
  it('counts distinct newly contained allergens, excluding may-contain warnings', () => {
    const summary = reportSummary([log, { ...log, newly_added_allergens: ['Sesame', 'Wheat'] }], new Date('2026-11-16'), new Date('2026-11-24'));
    expect(summary.newAllergens).toBe(2);
  });
  it('deduplicates dishes across recorded swaps', () => {
    expect(reportSummary([log, { ...log, affected_menu_items: ['bowl', 'burger'] }], new Date('2026-11-16'), new Date('2026-11-24')).dishes).toBe(3);
  });
  it('requires staff confirmation for every publish source before the report can show 100%', () => {
    for (const source of ['PHOTO', 'DEMO_SAMPLE', 'KNOWN_PRODUCT']) {
      const review = { ingredientId: '00000000-0000-4000-8000-000000000001', logId: '00000000-0000-4000-8000-000000000002', knownProductId: '00000000-0000-4000-8000-000000000003', brand: 'Replacement', ingredientText: 'sesame', detectedAllergens: ['Sesame'], mayContainAllergens: [], photoPath: source === 'PHOTO' ? 'staff/label.jpg' : null, source, checked: true };
      expect(publishSchema.safeParse(review).success).toBe(true);
      expect(publishSchema.safeParse({ ...review, checked: false }).success).toBe(false);
    }
    expect(reportSummary([log], new Date('2026-11-16'), new Date('2026-11-24')).confirmationPercent).toBe(100);
    expect(reportSummary([], new Date('2026-11-16'), new Date('2026-11-24')).confirmationPercent).toBeNull();
  });
});