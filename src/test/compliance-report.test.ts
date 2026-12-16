import { describe, expect, it } from 'vitest';
import { defaultReportDays, endedLabel, reportPeriod, reportSummary, sourceLabel } from '@/lib/compliance-report';
import { log } from './fixtures';

describe('Allergen report', () => {
  it('defaults to the last seven days', () => {
    expect(defaultReportDays).toBe(7);
    const now = new Date(2026, 11, 16, 12);
    expect(reportPeriod(now).start).toEqual(new Date(2026, 11, 9, 12));
    expect(reportPeriod(now).end).toEqual(now);
  });
  it('includes swaps in the period whether in use or ended', () => {
    const { start, end } = reportPeriod(new Date('2026-12-16T12:00:00Z'));
    const summary = reportSummary([log, { ...log, status: 'ENDED', ended_reason: 'RAN_OUT', created_at: start.toISOString() }, { ...log, created_at: '2026-12-01T12:00:00Z' }, { ...log, created_at: '2026-12-17T12:00:00Z' }], start, end);
    expect(summary.substitutions).toBe(2);
    expect(summary.ended).toBe(1);
  });
  it('counts distinct new allergens and dishes', () => {
    const summary = reportSummary([log, { ...log, newly_added_allergens: ['Sesame', 'Wheat'], affected_menu_items: ['Teriyaki Chicken Bowl', 'Burger'] }], new Date('2026-12-10'), new Date('2026-12-17'));
    expect(summary.newAllergens).toBe(2);
    expect(summary.dishes).toBe(3);
  });
  it('shows N/A instead of 100% when there were no swaps', () => {
    expect(reportSummary([log], new Date('2026-12-10'), new Date('2026-12-17')).confirmationPercent).toBe(100);
    expect(reportSummary([], new Date('2026-12-10'), new Date('2026-12-17')).confirmationPercent).toBeNull();
  });
  it('names sources and end reasons in plain words', () => {
    expect(sourceLabel('BARCODE')).toBe('Barcode');
    expect(endedLabel('AUTO_EXPIRED')).toBe('Ended automatically');
  });
});
