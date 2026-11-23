import { describe, expect, it } from 'vitest';
import { formatViewerTime, supplierSwapLabel } from '@/lib/viewer-time';

describe('Viewer-local dates', () => {
  it('formats the timestamp in the current viewer timezone without forcing UTC', () => {
    const value = '2026-11-23T06:54:00Z';
    expect(formatViewerTime(value)).toBe(new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' }));
    expect(formatViewerTime('not a date')).toBe('Unavailable');
  });
  it('labels a swap today only when its date is the viewer’s current local day', () => {
    const now = new Date(2026, 10, 22, 23, 54);
    expect(supplierSwapLabel(new Date(2026, 10, 22, 10).toISOString(), now)).toBe('Updated today · supplier swap');
    expect(supplierSwapLabel(new Date(2026, 10, 21, 10).toISOString(), now)).not.toContain('today');
  });
});